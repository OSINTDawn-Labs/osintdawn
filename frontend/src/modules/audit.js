import React, { useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, DataTable, EmptyState, Select, Spinner, useAsync } from '../ui/components.js';
import { errorToast } from '../state.js';
import { formatDate } from '../utils/format.js';

export function AuditView() {
  const [nonce, setNonce] = useState(0);
  const { data, loading } = useAsync(() => api.get('/api/audit?limit=300'), [nonce]);
  const [verification, setVerification] = useState(null);
  const [evidenceId, setEvidenceId] = useState('');
  const { data: evidencePage } = useAsync(() => api.get('/api/data/evidence?limit=500'), []);
  const { data: custody } = useAsync(() => (evidenceId ? api.get(`/api/custody/${evidenceId}`) : Promise.resolve(null)), [evidenceId, nonce]);

  const verify = async () => {
    try {
      setVerification(await api.get('/api/audit/verify'));
    } catch (err) {
      errorToast(err);
    }
  };

  const columns = [
    { key: 'seq', label: '#' },
    { key: 'action', label: 'Ação' },
    { key: 'actor', label: 'Ator' },
    { key: 'result', label: 'Resultado' },
    { key: 'at', label: 'Quando', render: (row) => formatDate(row.at) },
    { key: 'hash', label: 'Hash', render: (row) => html`<span className="mono small">${String(row.hash).slice(0, 12)}…</span>` },
  ];

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Auditoria e integridade</h2>
        <p className="muted">Trilha encadeada por hash. Detecta alteração de registros passados; não promete inviolabilidade contra quem controla a máquina e as chaves.</p>
      </div>
      <div className="row gap">
        <${Button} onClick=${verify}>Verificar cadeia<//>
        ${verification ? html`<${Badge} tone=${verification.ok ? 'success' : 'danger'}>${verification.ok ? `Íntegra (${verification.count} eventos)` : verification.error}<//>` : null}
      </div>
    </header>
    ${loading ? html`<${Spinner} />` : null}
    ${!loading ? html`<${DataTable} columns=${columns} rows=${data?.items ?? []} empty="Nenhum evento de auditoria." />` : null}

    <div className="panel" style=${{ marginTop: '1.5rem' }}>
      <h3>Cadeia de custódia de uma evidência</h3>
      <div className="row gap">
        <${Select} value=${evidenceId} onChange=${setEvidenceId} placeholder="Selecione uma evidência" options=${(evidencePage?.items ?? []).map((e) => ({ value: e.id, label: e.title }))} />
        ${custody ? html`<${Badge} tone=${custody.verification.ok ? 'success' : 'danger'}>${custody.verification.ok ? 'Cadeia íntegra' : custody.verification.error}<//>` : null}
      </div>
      ${custody
        ? html`<div className="table-wrap" style=${{ marginTop: '1rem' }}><table className="table compact">
            <thead><tr><th>#</th><th>Ação</th><th>Ator</th><th>Quando</th><th>Resultado</th><th>Hash</th></tr></thead>
            <tbody>${custody.events.map((event) => html`<tr key=${event.id}>
              <td>${event.seq}</td><td>${event.action}</td><td>${event.actor}</td>
              <td>${formatDate(event.at)}</td><td>${event.result}</td>
              <td className="mono small">${String(event.newHash).slice(0, 12)}…</td>
            </tr>`)}</tbody>
          </table></div>`
        : html`<${EmptyState} title="Selecione uma evidência" hint="Cada importação, verificação e exportação é registrada em cadeia." />`}
    </div>
  </section>`;
}
