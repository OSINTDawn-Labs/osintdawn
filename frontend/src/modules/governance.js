import React, { useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, DataTable, Field, Modal, Select, Spinner, TextArea, useAsync } from '../ui/components.js';
import { errorToast, toast } from '../state.js';
import { formatDate } from '../utils/format.js';

export function GovernanceView() {
  const [nonce, setNonce] = useState(0);
  const { data: expiring, loading } = useAsync(() => api.get('/api/governance/expiring'), [nonce]);
  const { data: policies } = useAsync(() => api.get('/api/data/retention_policies?limit=200'), [nonce]);
  const { data: events } = useAsync(() => api.get('/api/data/retention_events?limit=200'), [nonce]);
  const [reviewing, setReviewing] = useState(null);

  const columns = [
    { key: 'objectCollection', label: 'Coleção' },
    { key: 'title', label: 'Objeto', render: (row) => row.title ?? row.objectId },
    { key: 'reason', label: 'Motivo' },
    { key: 'dueAt', label: 'Vencimento', render: (row) => formatDate(row.dueAt) },
  ];

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Governança e retenção</h2>
        <p className="muted">Sinaliza objetos vencidos para revisão humana. Nada é excluído automaticamente. O OSINTDawn oferece ferramentas; não declara conformidade legal automática.</p>
      </div>
    </header>

    ${loading ? html`<${Spinner} />` : null}
    <${DataTable} columns=${columns} rows=${expiring ?? []} onRowClick=${(row) => setReviewing(row)} empty="Nenhum objeto vencido no momento." />

    <div className="two-col" style=${{ marginTop: '1.5rem' }}>
      <div className="panel">
        <h3>Políticas de retenção</h3>
        <ul className="simple-list">
          ${(policies?.items ?? []).map(
            (policy) => html`<li key=${policy.id}>
              <strong>${policy.name}</strong>
              <span className="muted small"> · ${policy.scope} · ${policy.days} dias · ${policy.action} · ${policy.enabled ? 'ativa' : 'inativa'}</span>
            </li>`,
          )}
          ${(policies?.items ?? []).length === 0 ? html`<li className="muted">Nenhuma política definida.</li>` : null}
        </ul>
      </div>
      <div className="panel">
        <h3>Decisões registradas</h3>
        <ul className="simple-list">
          ${(events?.items ?? []).map(
            (event) => html`<li key=${event.id}>
              <${Badge}>${event.decision}<//> ${event.objectCollection}/${event.objectId}
              <span className="muted small"> · ${event.actor} · ${formatDate(event.at)}</span>
            </li>`,
          )}
          ${(events?.items ?? []).length === 0 ? html`<li className="muted">Nenhuma revisão registrada.</li>` : null}
        </ul>
      </div>
    </div>

    ${reviewing
      ? html`<${ReviewModal}
          item=${reviewing}
          onClose=${() => setReviewing(null)}
          onSaved=${() => { setReviewing(null); setNonce((n) => n + 1); toast('Decisão de retenção registrada.'); }}
        />`
      : null}
  </section>`;
}

function ReviewModal({ item, onClose, onSaved }) {
  const [decision, setDecision] = useState('kept');
  const [justification, setJustification] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState(null);
  const submit = async () => {
    try {
      await api.post('/api/governance/review', {
        objectCollection: item.objectCollection,
        objectId: item.objectId,
        decision,
        justification,
        confirmDelete,
      });
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  };
  return html`<${Modal}
    title="Revisão de retenção"
    onClose=${onClose}
    footer=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} variant=${decision === 'deleted' ? 'danger' : 'primary'} onClick=${submit}>Registrar decisão<//>`}
  >
    <p className="muted">${item.objectCollection} · ${item.title ?? item.objectId} · vencido em ${formatDate(item.dueAt)}</p>
    <div className="form-grid">
      <${Field} label="Decisão">
        <${Select} value=${decision} onChange=${setDecision} options=${[
          { value: 'kept', label: 'Manter' },
          { value: 'archived', label: 'Arquivar' },
          { value: 'flagged', label: 'Sinalizar para revisão' },
          { value: 'anonymized', label: 'Anonimizar (registrar decisão)' },
          { value: 'deleted', label: 'Excluir definitivamente' },
        ]} />
      <//>
      <${Field} label="Justificativa (obrigatória)">
        <${TextArea} rows=${3} value=${justification} onChange=${setJustification} />
      <//>
      ${decision === 'deleted'
        ? html`<label className="checkbox"><input type="checkbox" checked=${confirmDelete} onChange=${(e) => setConfirmDelete(e.target.checked)} /> Confirmo a exclusão após revisão (irreversível)</label>`
        : null}
      ${error ? html`<p className="form-error">${error}</p>` : null}
    </div>
  <//>`;
}
