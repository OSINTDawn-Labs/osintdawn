import React, { useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, DataTable, EmptyState, Field, Select, Spinner, Tabs, TextArea, useAsync } from '../ui/components.js';
import { RecordForm } from './generic.js';
import { errorToast, toast } from '../state.js';

const CLAIMS_CONFIG = {
  collection: 'claims',
  title: 'Afirmações',
  labelField: 'text',
  fields: [
    { key: 'text', label: 'Afirmação', type: 'textarea', required: true },
    { key: 'classification', label: 'Classificação', type: 'select', required: true, options: ['observed', 'reported', 'inference', 'hypothesis', 'assessment', 'conclusion'].map((v) => ({ value: v, label: v })) },
    { key: 'confidence', label: 'Confiança analítica', type: 'select', options: ['unknown', 'low', 'medium', 'high'].map((v) => ({ value: v, label: v })) },
    { key: 'status', label: 'Status', type: 'select', options: ['open', 'accepted', 'rejected', 'superseded'].map((v) => ({ value: v, label: v })) },
    { key: 'caseIds', label: 'Casos', type: 'refMulti', collection: 'cases', labelField: 'title' },
    { key: 'notes', label: 'Notas', type: 'textarea' },
  ],
};

const HYPOTHESES_CONFIG = {
  collection: 'hypotheses',
  title: 'Hipóteses',
  labelField: 'title',
  fields: [
    { key: 'title', label: 'Hipótese', type: 'text', required: true },
    { key: 'description', label: 'Descrição', type: 'textarea' },
    { key: 'status', label: 'Status', type: 'select', options: ['proposed', 'active', 'supported', 'refuted', 'inconclusive', 'merged'].map((v) => ({ value: v, label: v })) },
    { key: 'confidence', label: 'Confiança', type: 'select', options: ['unknown', 'low', 'medium', 'high'].map((v) => ({ value: v, label: v })) },
    { key: 'caseIds', label: 'Casos', type: 'refMulti', collection: 'cases', labelField: 'title' },
    { key: 'assumptions', label: 'Pressupostos', type: 'list' },
    { key: 'predictions', label: 'Previsões', type: 'list' },
    { key: 'notes', label: 'Notas', type: 'textarea' },
  ],
};

const STANCE_GLYPH = {
  supports: '＋', contradicts: '✕', partially_supports: '◐', contextualizes: 'ℹ', unrelated: '·', insufficient: '?',
  favors: '＋', against: '✕', neutral: '·', not_applicable: '—',
};

export function AnalysisView() {
  const [tab, setTab] = useState('claims');
  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Análise de inteligência</h2>
        <p className="muted">Separação explícita entre observação, informação reportada, inferência, hipótese, avaliação e conclusão. O sistema organiza; o analista decide.</p>
      </div>
    </header>
    <${Tabs} tabs=${[{ id: 'claims', label: 'Afirmações e evidências' }, { id: 'hypotheses', label: 'Hipóteses' }, { id: 'ach', label: 'Matriz ACH' }]} active=${tab} onChange=${setTab} />
    ${tab === 'claims' ? html`<${ClaimsPanel} />` : null}
    ${tab === 'hypotheses' ? html`<${HypothesesPanel} />` : null}
    ${tab === 'ach' ? html`<${AchPanel} />` : null}
  </section>`;
}

function ClaimsPanel() {
  const [nonce, setNonce] = useState(0);
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);
  const { data, loading } = useAsync(() => api.get('/api/data/claims?limit=500'), [nonce]);
  const { data: matrix, reload: reloadMatrix } = useAsync(() => (selected ? api.get(`/api/matrices/claims/${selected}`) : Promise.resolve(null)), [selected, nonce]);
  const { data: evidencePage } = useAsync(() => api.get('/api/data/evidence?limit=500'), []);
  const [link, setLink] = useState({ evidenceId: '', stance: 'supports', justification: '' });
  const claims = data?.items ?? [];

  const addLink = async () => {
    if (!link.evidenceId || !link.justification.trim()) return errorToast(new Error('Selecione a evidência e justifique o vínculo.'));
    try {
      await api.post('/api/data/claim_evidence', { ...link, claimId: selected });
      setLink({ evidenceId: '', stance: 'supports', justification: '' });
      reloadMatrix();
      toast('Vínculo registrado.');
    } catch (err) {
      errorToast(err);
    }
  };

  return html`<div className="analysis-grid">
    <div>
      <div className="toolbar">
        <${Button} variant="primary" onClick=${() => setEditing({ record: null })}>+ Nova afirmação<//>
      </div>
      ${loading ? html`<${Spinner} />` : null}
      ${!loading && claims.length === 0 ? html`<${EmptyState} title="Nenhuma afirmação" hint="Registre afirmações com classificação epistêmica explícita." />` : null}
      <ul className="record-list">
        ${claims.map(
          (claim) => html`<li key=${claim.id} className=${claim.id === selected ? 'active' : ''}>
            <button onClick=${() => setSelected(claim.id)}>
              <span className="record-primary">${claim.text}</span>
              <span className="record-meta"><${Badge}>${claim.classification}<//> <${Badge} tone="neutral">${claim.status}<//></span>
            </button>
          </li>`,
        )}
      </ul>
    </div>
    <div className="panel">
      ${matrix
        ? html`<>
            <div className="row spread">
              <h3>Matriz da afirmação</h3>
              <${Button} size="sm" onClick=${() => setEditing({ record: matrix.claim })}>Editar<//>
            </div>
            <p className="quote">“${matrix.claim.text}”</p>
            <table className="table compact">
              <thead><tr><th>Evidência</th><th>Posição</th><th>Justificativa</th></tr></thead>
              <tbody>
                ${matrix.links.map((l) => html`<tr key=${l.id}>
                  <td>${l.evidenceTitle}</td>
                  <td><span className="stance">${STANCE_GLYPH[l.stance] ?? '?'} ${l.stance}</span></td>
                  <td>${l.justification}</td>
                </tr>`)}
                ${matrix.links.length === 0 ? html`<tr><td colSpan="3" className="muted">Nenhum vínculo de evidência ainda.</td></tr>` : null}
              </tbody>
            </table>
            <h4>Vincular evidência</h4>
            <div className="form-grid">
              <${Field} label="Evidência">
                <${Select} value=${link.evidenceId} onChange=${(v) => setLink((s) => ({ ...s, evidenceId: v }))} placeholder="Selecione" options=${(evidencePage?.items ?? []).map((e) => ({ value: e.id, label: e.title }))} />
              <//>
              <${Field} label="Posição">
                <${Select} value=${link.stance} onChange=${(v) => setLink((s) => ({ ...s, stance: v }))} options=${['supports', 'contradicts', 'partially_supports', 'contextualizes', 'unrelated', 'insufficient'].map((v) => ({ value: v, label: v }))} />
              <//>
              <${Field} label="Justificativa (obrigatória)">
                <${TextArea} rows=${2} value=${link.justification} onChange=${(v) => setLink((s) => ({ ...s, justification: v }))} />
              <//>
              <${Button} variant="primary" onClick=${addLink}>Registrar vínculo<//>
            </div>
          </>`
        : html`<${EmptyState} title="Selecione uma afirmação" hint="A matriz mostra quais evidências apoiam, contradizem ou contextualizam cada afirmação." />`}
    </div>
    ${editing ? html`<${RecordForm} config=${CLAIMS_CONFIG} record=${editing.record} onClose=${() => setEditing(null)} onSaved=${() => { setEditing(null); setNonce((n) => n + 1); }} />` : null}
  </div>`;
}

function HypothesesPanel() {
  const [nonce, setNonce] = useState(0);
  const [editing, setEditing] = useState(null);
  const { data, loading } = useAsync(() => api.get('/api/data/hypotheses?limit=500'), [nonce]);
  const rows = data?.items ?? [];
  return html`<div>
    <div className="toolbar"><${Button} variant="primary" onClick=${() => setEditing({ record: null })}>+ Nova hipótese<//></div>
    ${loading ? html`<${Spinner} />` : null}
    <${DataTable}
      columns=${[
        { key: 'title', label: 'Hipótese' },
        { key: 'status', label: 'Status' },
        { key: 'confidence', label: 'Confiança' },
        { key: 'assumptions', label: 'Pressupostos', render: (row) => (row.assumptions ?? []).length },
        { key: 'predictions', label: 'Previsões', render: (row) => (row.predictions ?? []).length },
      ]}
      rows=${rows}
      onRowClick=${(row) => setEditing({ record: row })}
      empty="Nenhuma hipótese registrada."
    />
    ${editing ? html`<${RecordForm} config=${HYPOTHESES_CONFIG} record=${editing.record} onClose=${() => setEditing(null)} onSaved=${() => { setEditing(null); setNonce((n) => n + 1); }} />` : null}
  </div>`;
}

function AchPanel() {
  const [nonce, setNonce] = useState(0);
  const { data, loading } = useAsync(() => api.get('/api/matrices/ach'), [nonce]);
  const { data: evidencePage } = useAsync(() => api.get('/api/data/evidence?limit=500'), []);
  const [link, setLink] = useState({ hypothesisId: '', evidenceId: '', stance: 'favors', weight: 'moderate', justification: '' });
  const hypotheses = data?.hypotheses ?? [];
  const evidence = data?.evidence ?? [];

  const addLink = async () => {
    if (!link.hypothesisId || !link.evidenceId || !link.justification.trim()) {
      return errorToast(new Error('Selecione hipótese, evidência e justificativa.'));
    }
    try {
      await api.post('/api/data/hypothesis_evidence', link);
      setLink((s) => ({ ...s, evidenceId: '', justification: '' }));
      setNonce((n) => n + 1);
      toast('Avaliação registrada.');
    } catch (err) {
      errorToast(err);
    }
  };

  if (loading) return html`<${Spinner} />`;
  return html`<div className="ach">
    ${hypotheses.length === 0
      ? html`<${EmptyState} title="Nenhuma hipótese" hint="Cadastre hipóteses concorrentes para montar a matriz ACH." />`
      : html`<div className="table-wrap"><table className="table ach-table">
          <thead><tr><th>Hipótese \\ Evidência</th>${evidence.map((e) => html`<th key=${e.id} title=${e.title}>${e.title.slice(0, 18)}${e.title.length > 18 ? '…' : ''}</th>`)}<th>Resumo</th></tr></thead>
          <tbody>
            ${hypotheses.map(
              (h) => html`<tr key=${h.id}>
                <th scope="row">${h.title}</th>
                ${evidence.map((e) => html`<td key=${e.id} className="ach-cell">${data.cells[h.id]?.[e.id] ? html`<span title=${data.cells[h.id][e.id].justification}>${STANCE_GLYPH[data.cells[h.id][e.id].stance] ?? '?'}</span>` : '·'}</td>`)}
                <td className="small">＋${data.summary[h.id].favors} ✕${data.summary[h.id].against} ·${data.summary[h.id].neutral}</td>
              </tr>`,
            )}
          </tbody>
        </table></div>`}
    <div className="panel" style=${{ marginTop: '1rem' }}>
      <h3>Registrar avaliação</h3>
      <div className="form-grid">
        <${Field} label="Hipótese"><${Select} value=${link.hypothesisId} onChange=${(v) => setLink((s) => ({ ...s, hypothesisId: v }))} placeholder="Selecione" options=${hypotheses.map((h) => ({ value: h.id, label: h.title }))} /><//>
        <${Field} label="Evidência"><${Select} value=${link.evidenceId} onChange=${(v) => setLink((s) => ({ ...s, evidenceId: v }))} placeholder="Selecione" options=${(evidencePage?.items ?? []).map((e) => ({ value: e.id, label: e.title }))} /><//>
        <${Field} label="Posição"><${Select} value=${link.stance} onChange=${(v) => setLink((s) => ({ ...s, stance: v }))} options=${['favors', 'against', 'neutral', 'not_applicable'].map((v) => ({ value: v, label: v }))} /><//>
        <${Field} label="Peso"><${Select} value=${link.weight} onChange=${(v) => setLink((s) => ({ ...s, weight: v }))} options=${['weak', 'moderate', 'strong'].map((v) => ({ value: v, label: v }))} /><//>
        <${Field} label="Justificativa (obrigatória)"><${TextArea} rows=${2} value=${link.justification} onChange=${(v) => setLink((s) => ({ ...s, justification: v }))} /><//>
        <${Button} variant="primary" onClick=${addLink}>Registrar<//>
      </div>
    </div>
  </div>`;
}
