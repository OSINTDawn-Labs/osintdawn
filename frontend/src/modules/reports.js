import React, { useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, EmptyState, Field, MarkdownView, Select, Spinner, TextInput, useAsync } from '../ui/components.js';
import { errorToast, toast } from '../state.js';

export function ReportsView() {
  const [nonce, setNonce] = useState(0);
  const { data: templates } = useAsync(() => api.get('/api/reports/templates'), []);
  const { data: cases } = useAsync(() => api.get('/api/data/cases?limit=500'), []);
  const { data: reportsPage, loading } = useAsync(() => api.get('/api/data/reports?limit=200'), [nonce]);
  const [form, setForm] = useState({ caseId: '', templateId: 'executive', title: '' });
  const [generated, setGenerated] = useState(null);
  const [busy, setBusy] = useState(false);
  const [selectedReport, setSelectedReport] = useState(null);
  const { data: snapshots } = useAsync(() => (selectedReport ? api.get(`/api/reports/${selectedReport}/snapshots`) : Promise.resolve([])), [selectedReport]);
  const { data: rendered } = useAsync(
    () => (generated?.snapshot?.content ? api.post('/api/markdown', { text: generated.snapshot.content }) : Promise.resolve(null)),
    [generated],
  );

  const generate = async () => {
    if (!form.caseId || !form.title.trim()) return errorToast(new Error('Selecione o caso e informe o título.'));
    setBusy(true);
    try {
      const result = await api.post('/api/reports/generate', form);
      setGenerated(result);
      setNonce((n) => n + 1);
      toast('Relatório emitido e congelado em snapshot.');
    } catch (err) {
      errorToast(err);
    } finally {
      setBusy(false);
    }
  };

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Reports Studio</h2>
        <p className="muted">Relatórios referenciados com snapshot imutável: hash dos dados, manifesto e citações navegáveis.</p>
      </div>
    </header>

    <div className="panel">
      <h3>Emitir relatório</h3>
      <div className="form-grid two">
        <${Field} label="Caso"><${Select} value=${form.caseId} onChange=${(v) => setForm((f) => ({ ...f, caseId: v }))} placeholder="Selecione" options=${(cases?.items ?? []).map((c) => ({ value: c.id, label: c.title }))} /><//>
        <${Field} label="Modelo"><${Select} value=${form.templateId} onChange=${(v) => setForm((f) => ({ ...f, templateId: v }))} options=${(templates ?? []).map((t) => ({ value: t.id, label: t.name }))} /><//>
        <${Field} label="Título"><${TextInput} value=${form.title} onChange=${(v) => setForm((f) => ({ ...f, title: v }))} /><//>
      </div>
      <div className="row gap" style=${{ marginTop: '1rem' }}>
        <${Button} variant="primary" disabled=${busy} onClick=${generate}>${busy ? 'Gerando…' : 'Gerar e congelar'}<//>
      </div>
    </div>

    ${generated
      ? html`<div className="panel">
          <div className="row spread">
            <h3>${generated.report.title}</h3>
            <div className="row gap">
              <${Button} size="sm" onClick=${() => api.download(`/api/report-snapshots/${generated.snapshot.id}/export?format=markdown`, 'relatorio.md').catch(errorToast)}>Markdown<//>
              <${Button} size="sm" onClick=${() => api.download(`/api/report-snapshots/${generated.snapshot.id}/export?format=html`, 'relatorio.html').catch(errorToast)}>HTML<//>
              <${Button} size="sm" onClick=${() => api.download(`/api/report-snapshots/${generated.snapshot.id}/export?format=json`, 'relatorio.json').catch(errorToast)}>JSON<//>
            </div>
          </div>
          <p className="muted small">dataHash ${generated.snapshot.dataHash.slice(0, 16)}… · manifestHash ${generated.snapshot.manifestHash.slice(0, 16)}… · ${generated.snapshot.citationCount} referência(s)</p>
          <div className="report-preview"><${MarkdownView} renderedHtml=${rendered?.html ?? ''} /></div>
        </div>`
      : null}

    <div className="panel">
      <h3>Relatórios emitidos</h3>
      ${loading ? html`<${Spinner} />` : null}
      ${!loading && (reportsPage?.items ?? []).length === 0 ? html`<${EmptyState} title="Nenhum relatório emitido" />` : null}
      <ul className="record-list">
        ${(reportsPage?.items ?? []).map(
          (report) => html`<li key=${report.id} className=${selectedReport === report.id ? 'active' : ''}>
            <button onClick=${() => setSelectedReport(report.id)}>
              <span className="record-primary">${report.title}</span>
              <span className="record-meta"><${Badge}>${report.status}<//> <span className="muted small">${new Date(report.createdAt).toLocaleString('pt-BR')}</span></span>
            </button>
          </li>`,
        )}
      </ul>
      ${selectedReport
        ? html`<div className="snapshot-list">
            <h4>Snapshots</h4>
            ${(snapshots?.items ?? []).map(
              (snap) => html`<div key=${snap.id} className="snapshot-row">
                <div>
                  <strong>${new Date(snap.generatedAt).toLocaleString('pt-BR')}</strong>
                  <span className="muted small"> · ${snap.templateId} · ${snap.citationCount} refs · dataHash ${snap.dataHash.slice(0, 12)}…</span>
                </div>
                <div className="row gap">
                  <${Button} size="sm" onClick=${() => api.download(`/api/report-snapshots/${snap.id}/export?format=markdown`, 'relatorio.md').catch(errorToast)}>MD<//>
                  <${Button} size="sm" onClick=${() => api.download(`/api/report-snapshots/${snap.id}/export?format=html`, 'relatorio.html').catch(errorToast)}>HTML<//>
                  <${Button} size="sm" onClick=${() => api.download(`/api/report-snapshots/${snap.id}/export?format=json`, 'relatorio.json').catch(errorToast)}>JSON<//>
                </div>
              </div>`,
            )}
          </div>`
        : null}
    </div>
  </section>`;
}
