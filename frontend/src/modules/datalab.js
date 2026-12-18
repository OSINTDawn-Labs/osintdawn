import React, { useRef, useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, DataTable, EmptyState, Field, Modal, Select, Spinner, TextInput, useAsync } from '../ui/components.js';
import { errorToast, toast } from '../state.js';

export function DataLabView() {
  const [nonce, setNonce] = useState(0);
  const { data, loading } = useAsync(() => api.get('/api/data/datasets?limit=500'), [nonce]);
  const [preview, setPreview] = useState(null);
  const [viewing, setViewing] = useState(null);
  const fileRef = useRef(null);
  const [title, setTitle] = useState('');
  const [caseId, setCaseId] = useState('');
  const { data: cases } = useAsync(() => api.get('/api/data/cases?limit=500'), []);
  const [busy, setBusy] = useState(false);

  const onFile = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const result = await api.upload('/api/datasets/preview', file);
      setPreview({ ...result, file });
      setTitle(file.name.replace(/\.[^.]+$/, ''));
    } catch (err) {
      errorToast(err);
    } finally {
      setBusy(false);
    }
  };

  const confirmImport = async () => {
    setBusy(true);
    try {
      await api.upload('/api/datasets/import', preview.file, {
        'x-title': encodeURIComponent(title || preview.file.name),
        ...(caseId ? { 'x-case-ids': caseId } : {}),
      });
      toast('Dataset importado.');
      setPreview(null);
      if (fileRef.current) fileRef.current.value = '';
      setNonce((n) => n + 1);
    } catch (err) {
      errorToast(err);
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { key: 'title', label: 'Dataset' },
    { key: 'format', label: 'Formato' },
    { key: 'rows', label: 'Linhas' },
    { key: 'columns', label: 'Colunas', render: (row) => (row.columns ?? []).length },
    { key: 'createdAt', label: 'Importado em', render: (row) => new Date(row.createdAt).toLocaleString('pt-BR') },
  ];

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Data Lab</h2>
        <p className="muted">Importação assistida de CSV, TSV, JSON, JSONL e XLSX com prévia, validação e relatório. Linhas ficam cifradas no workspace.</p>
      </div>
    </header>
    <div className="panel">
      <h3>Importar planilha</h3>
      <input ref=${fileRef} type="file" className="input-file" accept=".csv,.tsv,.json,.jsonl,.xlsx" onChange=${(e) => onFile(e.target.files?.[0])} />
      ${busy && !preview ? html`<${Spinner} />` : null}
    </div>
    ${preview
      ? html`<div className="panel">
          <h3>Prévia · ${preview.format}${preview.sheetName ? ` · ${preview.sheetName}` : ''}</h3>
          <p className="muted small">${preview.totalRows} linha(s) · ${preview.columns.length} coluna(s) · ${preview.duplicates} duplicata(s) · ${preview.issues.length} aviso(s) de estrutura.</p>
          ${preview.sheets?.length > 1 ? html`<p className="muted small">Abas disponíveis: ${preview.sheets.join(', ')} (importa a primeira).</p>` : null}
          <div className="table-wrap preview-table"><table className="table compact">
            <thead><tr>${preview.columns.map((c) => html`<th key=${c}>${c}</th>`)}</tr></thead>
            <tbody>${preview.sample.slice(0, 8).map((row, i) => html`<tr key=${i}>${preview.columns.map((c) => html`<td key=${c}>${String(row[c] ?? '')}</td>`)}</tr>`)}</tbody>
          </table></div>
          <div className="form-grid" style=${{ marginTop: '1rem' }}>
            <${Field} label="Título do dataset"><${TextInput} value=${title} onChange=${setTitle} /><//>
            <${Field} label="Caso (opcional)"><${Select} value=${caseId} onChange=${setCaseId} placeholder="—" options=${(cases?.items ?? []).map((c) => ({ value: c.id, label: c.title }))} /><//>
          </div>
          <div className="row gap">
            <${Button} variant="primary" disabled=${busy} onClick=${confirmImport}>Confirmar importação<//>
            <${Button} onClick=${() => setPreview(null)}>Cancelar<//>
          </div>
        </div>`
      : null}
    ${loading ? html`<${Spinner} />` : null}
    ${!loading ? html`<${DataTable} columns=${columns} rows=${data?.items ?? []} onRowClick=${(row) => setViewing(row)} empty="Nenhum dataset importado." />` : null}
    ${viewing ? html`<${DatasetModal} dataset=${viewing} onClose=${() => setViewing(null)} />` : null}
  </section>`;
}

function DatasetModal({ dataset, onClose }) {
  const [offset, setOffset] = useState(0);
  const limit = 50;
  const { data, loading } = useAsync(() => api.get(`/api/datasets/${dataset.id}/rows?limit=${limit}&offset=${offset}`), [dataset.id, offset]);
  return html`<${Modal}
    title=${dataset.title}
    onClose=${onClose}
    wide=${true}
    footer=${html`<${Button} onClick=${() => api.download(`/api/datasets/${dataset.id}/export.csv`, 'dataset.csv').catch(errorToast)}>Exportar CSV<//>
      <${Button} onClick=${() => api.download(`/api/datasets/${dataset.id}/export.xlsx`, 'dataset.xlsx').catch(errorToast)}>Exportar XLSX<//>`}
  >
    ${loading ? html`<${Spinner} />` : null}
    ${data
      ? html`<div className="table-wrap preview-table"><table className="table compact">
          <thead><tr>${(dataset.columns ?? []).map((c) => html`<th key=${c}>${c}</th>`)}</tr></thead>
          <tbody>${data.items.map((row, i) => html`<tr key=${i}>${(dataset.columns ?? []).map((c) => html`<td key=${c}>${String(row[c] ?? '')}</td>`)}</tr>`)}</tbody>
        </table></div>
        <div className="row gap" style=${{ marginTop: '1rem' }}>
          <${Button} disabled=${offset === 0} onClick=${() => setOffset(Math.max(0, offset - limit))}>Anterior<//>
          <span className="muted small">${offset + 1}–${Math.min(offset + limit, data.total)} de ${data.total}</span>
          <${Button} disabled=${offset + limit >= data.total} onClick=${() => setOffset(offset + limit)}>Próxima<//>
        </div>`
      : null}
    <p className="muted small" style=${{ marginTop: '1rem' }}>
      <${Badge}>SHA-256 ${String(dataset.sha256).slice(0, 16)}…<//>
      ${dataset.report?.duplicates ? html` <${Badge} tone="warning">${dataset.report.duplicates} duplicata(s)<//>` : null}
      ${dataset.report?.issues?.length ? html` <${Badge} tone="warning">${dataset.report.issues.length} aviso(s)<//>` : null}
    </p>
  <//>`;
}
