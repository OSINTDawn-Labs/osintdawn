import React, { useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, EmptyState, Spinner, useAsync } from '../ui/components.js';
import { RecordForm } from './generic.js';
import { errorToast } from '../state.js';

const COLUMNS = [
  ['todo', 'A fazer'],
  ['doing', 'Em andamento'],
  ['blocked', 'Bloqueada'],
  ['done', 'Concluída'],
  ['cancelled', 'Cancelada'],
];

const TASKS_CONFIG = {
  collection: 'tasks',
  title: 'Tarefas',
  labelField: 'title',
  fields: [
    { key: 'title', label: 'Título', type: 'text', required: true },
    { key: 'description', label: 'Descrição', type: 'textarea' },
    { key: 'status', label: 'Status', type: 'select', options: COLUMNS.map(([value, label]) => ({ value, label })) },
    { key: 'priority', label: 'Prioridade', type: 'select', options: ['low', 'medium', 'high', 'critical'].map((v) => ({ value: v, label: v })) },
    { key: 'dueAt', label: 'Prazo', type: 'datetime' },
    { key: 'caseIds', label: 'Casos', type: 'refMulti', collection: 'cases', labelField: 'title' },
    { key: 'checklist', label: 'Checklist', type: 'json', hint: 'Lista JSON de {label, done}.' },
  ],
};

export function TasksView() {
  const [nonce, setNonce] = useState(0);
  const { data: board, loading } = useAsync(() => api.get('/api/tasks/board'), [nonce]);
  const [editing, setEditing] = useState(null);
  const reload = () => setNonce((n) => n + 1);

  const move = async (task, status) => {
    try {
      await api.patch(`/api/data/tasks/${task.id}`, { patch: { status }, expectedVersion: task.version });
      reload();
    } catch (err) {
      errorToast(err);
    }
  };

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Tarefas e fluxo de trabalho</h2>
        <p className="muted">Kanban local com vínculos a casos, lacunas e contradições. Sem chamadas externas.</p>
      </div>
      <${Button} variant="primary" onClick=${() => setEditing({ record: null })}>+ Nova tarefa<//>
    </header>
    ${loading ? html`<${Spinner} />` : null}
    ${!loading
      ? html`<div className="kanban">
          ${COLUMNS.map(
            ([status, label]) => html`<div key=${status} className="kanban-column">
              <h3>${label} <span className="muted small">${(board?.[status] ?? []).length}</span></h3>
              <div className="kanban-cards">
                ${(board?.[status] ?? []).map(
                  (task) => html`<article key=${task.id} className="kanban-card">
                    <button className="kanban-title" onClick=${() => setEditing({ record: task })}>${task.title}</button>
                    <div className="row spread">
                      <${Badge} tone=${task.priority === 'critical' ? 'danger' : task.priority === 'high' ? 'warning' : 'neutral'}>${task.priority}<//>
                      <select className="mini-select" value=${status} onChange=${(e) => move(task, e.target.value)} aria-label="Mover tarefa">
                        ${COLUMNS.map(([value, label]) => html`<option key=${value} value=${value}>${label}</option>`)}
                      </select>
                    </div>
                    ${task.dueAt ? html`<span className="muted small">Prazo: ${new Date(task.dueAt).toLocaleDateString('pt-BR')}</span>` : null}
                  </article>`,
                )}
                ${(board?.[status] ?? []).length === 0 ? html`<p className="muted small">Vazio.</p>` : null}
              </div>
            </div>`,
          )}
        </div>`
      : null}
    ${editing ? html`<${RecordForm} config=${TASKS_CONFIG} record=${editing.record} onClose=${() => setEditing(null)} onSaved=${() => { setEditing(null); reload(); }} />` : null}
  </section>`;
}
