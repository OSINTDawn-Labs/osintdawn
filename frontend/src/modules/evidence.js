import React, { useRef, useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, DataTable, EmptyState, Field, Modal, Spinner, TextArea, TextInput, useAsync } from '../ui/components.js';
import { errorToast, toast } from '../state.js';
import { formatBytes, formatDate } from '../utils/format.js';

export function EvidenceView() {
  const [nonce, setNonce] = useState(0);
  const { data, loading, error } = useAsync(() => api.get('/api/data/evidence?limit=500'), [nonce]);
  const [importing, setImporting] = useState(false);
  const [detail, setDetail] = useState(null);
  const reload = () => setNonce((n) => n + 1);

  const columns = [
    { key: 'title', label: 'Título' },
    { key: 'mime', label: 'Tipo' },
    { key: 'size', label: 'Tamanho', render: (row) => formatBytes(row.size) },
    { key: 'status', label: 'Status', render: (row) => html`<${Badge} tone=${row.status === 'verified' ? 'success' : row.status === 'verification_failed' ? 'danger' : 'neutral'}>${row.status}<//>` },
    { key: 'duplicateOf', label: 'Duplicata', render: (row) => (row.duplicateOf ? html`<${Badge} tone="warning">sim<//>` : '—') },
    { key: 'acquiredAt', label: 'Obtida em', render: (row) => formatDate(row.acquiredAt) },
  ];

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Cofre de evidências</h2>
        <p className="muted">Originais preservados, cifrados e verificáveis por SHA-256, com cadeia de custódia por item.</p>
      </div>
      <${Button} variant="primary" onClick=${() => setImporting(true)}>+ Importar evidência<//>
    </header>
    ${loading ? html`<${Spinner} />` : null}
    ${error ? html`<${EmptyState} title="Falha ao carregar" hint=${error.message} />` : null}
    ${!loading && !error ? html`<${DataTable} columns=${columns} rows=${data.items} onRowClick=${setDetail} empty="Nenhuma evidência importada." />` : null}
    ${importing ? html`<${ImportEvidenceModal} onClose=${() => setImporting(false)} onImported=${() => { setImporting(false); reload(); }} />` : null}
    ${detail ? html`<${EvidenceDetail} evidence=${detail} onClose=${() => setDetail(null)} onChanged=${reload} />` : null}
  </section>`;
}

function ImportEvidenceModal({ onClose, onImported }) {
  const fileRef = useRef(null);
  const [method, setMethod] = useState('');
  const [caseIds, setCaseIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const { data: cases } = useAsync(() => api.get('/api/data/cases?limit=500'), []);
  const submit = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) return errorToast(new Error('Selecione um arquivo.'));
    setBusy(true);
    try {
      await api.upload('/api/evidence/import', file, {
        'x-case-ids': caseIds.join(','),
        ...(method ? { 'x-acquisition-method': encodeURIComponent(method) } : {}),
      });
      toast('Evidência importada e selada no cofre.');
      onImported();
    } catch (err) {
      errorToast(err);
    } finally {
      setBusy(false);
    }
  };
  return html`<${Modal}
    title="Importar evidência"
    onClose=${onClose}
    footer=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} variant="primary" disabled=${busy} onClick=${submit}>${busy ? 'Importando…' : 'Importar'}<//>`}
  >
    <div className="form-grid">
      <${Field} label="Arquivo" hint="Limite padrão de 50 MiB. O conteúdo é inspecionado; a extensão nunca é confiada.">
        <input ref=${fileRef} type="file" className="input-file" />
      <//>
      <${Field} label="Método de aquisição">
        <${TextInput} value=${method} onChange=${setMethod} placeholder="Ex.: download manual do portal X em 2026-01-10" />
      <//>
      <${Field} label="Casos vinculados">
        <div className="ref-list">
          ${(cases?.items ?? []).map(
            (kase) => html`<label key=${kase.id} className="checkbox small">
              <input type="checkbox" checked=${caseIds.includes(kase.id)} onChange=${(e) => setCaseIds((prev) => (e.target.checked ? [...prev, kase.id] : prev.filter((id) => id !== kase.id)))} />
              ${kase.title}
            </label>`,
          )}
          ${(cases?.items ?? []).length === 0 ? html`<span className="muted small">Nenhum caso criado.</span>` : null}
        </div>
      <//>
    </div>
  <//>`;
}

function EvidenceDetail({ evidence, onClose, onChanged }) {
  const [nonce, setNonce] = useState(0);
  const { data: custody, loading } = useAsync(() => api.get(`/api/custody/${evidence.id}`), [evidence.id, nonce]);
  const [result, setResult] = useState(null);
  const verify = async () => {
    try {
      const res = await api.post(`/api/evidence/${evidence.id}/verify`);
      setResult(res);
      setNonce((n) => n + 1);
      onChanged();
    } catch (err) {
      errorToast(err);
    }
  };
  const exportEvidence = async () => {
    try {
      const res = await api.post(`/api/evidence/${evidence.id}/export`);
      toast(`Exportado para ${res.path}`);
    } catch (err) {
      errorToast(err);
    }
  };
  return html`<${Modal}
    title=${evidence.title}
    onClose=${onClose}
    wide=${true}
    footer=${html`<${Button} onClick=${exportEvidence}>Exportar cópia controlada<//><${Button} variant="primary" onClick=${verify}>Verificar SHA-256<//>`}
  >
    <dl className="detail-grid">
      <div><dt>Nome original</dt><dd>${evidence.originalName}</dd></div>
      <div><dt>MIME detectado</dt><dd>${evidence.mime}</dd></div>
      <div><dt>Tamanho</dt><dd>${formatBytes(evidence.size)}</dd></div>
      <div><dt>SHA-256</dt><dd className="mono-break">${evidence.storedSha256}</dd></div>
      <div><dt>Status</dt><dd>${evidence.status}</dd></div>
      <div><dt>Importada em</dt><dd>${formatDate(evidence.createdAt)}</dd></div>
    </dl>
    ${evidence.warnings?.length
      ? html`<div className="warning-box">${evidence.warnings.map((w, i) => html`<p key=${i}>${w}</p>`)}</div>`
      : null}
    ${result
      ? html`<p className=${result.ok ? 'success-box' : 'warning-box'}>${result.ok ? 'Hash confirmado: o objeto confere com o original selado.' : `Falha de verificação: ${result.error}`}</p>`
      : null}
    <h3>Cadeia de custódia</h3>
    ${loading ? html`<${Spinner} />` : null}
    ${custody
      ? html`<p className="muted small">${custody.verification.ok ? 'Cadeia íntegra' : `Cadeia inválida: ${custody.verification.error}`} · ${custody.events.length} evento(s). Timestamps locais não são atestação temporal independente.</p>
          <div className="table-wrap"><table className="table">
            <thead><tr><th>#</th><th>Ação</th><th>Ator</th><th>Quando</th><th>Resultado</th><th>Hash</th></tr></thead>
            <tbody>${custody.events.map((event) => html`<tr key=${event.id}>
              <td>${event.seq}</td><td>${event.action}</td><td>${event.actor}</td>
              <td>${formatDate(event.at)}</td><td>${event.result}</td>
              <td className="mono small">${String(event.newHash).slice(0, 16)}…</td>
            </tr>`)}</tbody>
          </table></div>`
      : null}
  <//>`;
}
