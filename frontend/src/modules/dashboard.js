import React from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, EmptyState, Spinner, useAsync } from '../ui/components.js';
import { copyFor } from '../utils/format.js';
import { setView } from '../state.js';

const CASE_STATUS_PT = {
  planning: 'Planejamento',
  awaiting_material: 'Aguardando material',
  in_analysis: 'Em análise',
  in_review: 'Em revisão',
  suspended: 'Suspenso',
  completed: 'Concluído',
  archived: 'Arquivado',
};

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function DashboardView({ app }) {
  const workspaceId = app.status?.workspace?.id;
  const { data, loading, error, reload } = useAsync(() => api.get('/api/dashboard'), [workspaceId]);
  if (loading) return html`<div className="page"><${Spinner} /></div>`;
  if (error) return html`<div className="page"><${EmptyState} title="Falha ao carregar o dashboard" hint=${error.message} action=${html`<button className="btn" onClick=${reload}>Tentar novamente</button>`} /></div>`;
  const counters = [
    ['cases', 'Casos', 'case'],
    ['sources', 'Fontes', 'source'],
    ['evidence', 'Evidências', 'evidence'],
    ['entities', 'Entidades', 'entity'],
    ['relationships', 'Relações', 'graph'],
    ['claims', 'Afirmações', 'analysis'],
    ['hypotheses', 'Hipóteses', 'analysis'],
    ['notes', 'Notas', 'knowledge'],
    ['events', 'Eventos', 'timeline'],
    ['tasks', 'Tarefas', 'tasks'],
    ['reports', 'Relatórios', 'reports'],
    ['datasets', 'Datasets', 'datalab'],
  ];
  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>${data.workspace.name}</h2>
        <p className="muted">Visão geral do workspace · tudo derivado de dados reais do cofre local.</p>
      </div>
      <div className="row gap">
        <${Badge} tone=${data.encryption.atRest ? 'success' : 'danger'}>${data.encryption.atRest ? 'Criptografado em repouso' : 'Sem criptografia'}<//>
        <${Badge} tone=${data.integrity.audit && data.integrity.store ? 'success' : 'danger'}>
          ${data.integrity.audit && data.integrity.store ? 'Integridade OK' : 'Falha de integridade'}
        <//>
      </div>
    </header>

    <div className="stat-grid">
      ${counters.map(
        ([key, label, icon]) => html`<button key=${key} className="stat-card" onClick=${() => setView(key === 'relationships' ? 'linkAnalysis' : key === 'events' ? 'timeline' : key === 'datasets' ? 'datalab' : key === 'notes' ? 'knowledge' : key === 'reports' ? 'reports' : ['claims', 'hypotheses'].includes(key) ? 'analysis' : key)}>
          <span className="stat-value">${data.counts[key] ?? 0}</span>
          <span className="stat-label">${label}</span>
        </button>`,
      )}
    </div>

    <div className="dashboard-grid">
      <section className="panel">
        <h3>Casos por status</h3>
        ${Object.keys(data.casesByStatus).length === 0
          ? html`<p className="muted">Nenhum caso registrado.</p>`
          : html`<ul className="status-list">
              ${Object.entries(data.casesByStatus).map(
                ([status, count]) => html`<li key=${status}><span>${CASE_STATUS_PT[status] ?? status}</span><strong>${count}</strong></li>`,
              )}
            </ul>`}
      </section>

      <section className="panel">
        <h3>Saúde do workspace</h3>
        <ul className="health-list">
          <li><span>Banco de dados</span><${Badge} tone=${data.integrity.store ? 'success' : 'danger'}>${data.integrity.store ? 'Consistente' : 'Divergente'}<//></li>
          <li><span>Cadeia de auditoria</span><${Badge} tone=${data.integrity.audit ? 'success' : 'danger'}>${data.integrity.audit ? 'Verificada' : 'Quebrada'}<//></li>
          <li><span>Criptografia</span><${Badge} tone=${data.encryption.atRest ? 'success' : 'danger'}>${data.encryption.atRest ? data.encryption.algorithm : 'Desligada'}<//></li>
          <li><span>Objetos no cofre</span><span>${data.storage.objects} · ${formatBytes(data.storage.bytes)}</span></li>
          <li><span>Backups registrados</span><span>${data.backups}</span></li>
          <li><span>Tarefas em aberto</span><span>${data.tasksOpen}</span></li>
          <li><span>Revisões vencidas</span><span>${data.pendingReviews}</span></li>
        </ul>
      </section>

      <section className="panel panel-span">
        <h3>Últimas operações auditadas</h3>
        ${data.recentAudit.length === 0
          ? html`<p className="muted">Nenhuma operação registrada.</p>`
          : html`<ul className="audit-list">
              ${data.recentAudit.map(
                (event) => html`<li key=${event.id}>
                  <span className="audit-action">${event.action}</span>
                  <span className="muted">${event.actor}</span>
                  <time>${new Date(event.at).toLocaleString('pt-BR')}</time>
                </li>`,
              )}
            </ul>`}
      </section>
    </div>
  </section>`;
}
