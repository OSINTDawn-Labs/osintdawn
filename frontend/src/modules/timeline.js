import React, { useMemo, useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Button, DataTable, EmptyState, Select, Spinner, useAsync } from '../ui/components.js';
import { RecordForm } from './generic.js';
import { formatDate } from '../utils/format.js';

const WIDTH = 1000;
const HEIGHT = 260;

const EVENTS_CONFIG = {
  collection: 'events',
  title: 'Eventos',
  labelField: 'title',
  fields: [
    { key: 'title', label: 'Título', type: 'text', required: true },
    { key: 'startAt', label: 'Início', type: 'datetime', required: true },
    { key: 'endAt', label: 'Fim', type: 'datetime' },
    { key: 'precision', label: 'Precisão', type: 'select', options: ['exact', 'day', 'month', 'year', 'range', 'approximate', 'unknown'].map((v) => ({ value: v, label: v })) },
    { key: 'timezone', label: 'Fuso', type: 'text' },
    { key: 'place', label: 'Local', type: 'text' },
    { key: 'status', label: 'Status', type: 'select', options: ['reported', 'confirmed', 'disputed', 'approximate'].map((v) => ({ value: v, label: v })) },
    { key: 'epistemology', label: 'Epistemologia', type: 'select', options: ['observed', 'reported', 'inferred', 'assessed'].map((v) => ({ value: v, label: v })) },
    { key: 'confidence', label: 'Confiança', type: 'select', options: ['unknown', 'low', 'medium', 'high'].map((v) => ({ value: v, label: v })) },
    { key: 'caseIds', label: 'Casos', type: 'refMulti', collection: 'cases', labelField: 'title' },
    { key: 'entityIds', label: 'Entidades', type: 'refMulti', collection: 'entities', labelField: 'name' },
    { key: 'description', label: 'Descrição', type: 'textarea' },
    { key: 'notes', label: 'Observações', type: 'textarea' },
  ],
};

export function TimelineView() {
  const [nonce, setNonce] = useState(0);
  const [caseFilter, setCaseFilter] = useState('');
  const [editing, setEditing] = useState(null);
  const { data: timeline, loading } = useAsync(
    () => api.get(`/api/timeline?${caseFilter ? `case=${caseFilter}` : ''}`),
    [caseFilter, nonce],
  );
  const { data: cases } = useAsync(() => api.get('/api/data/cases?limit=500'), []);
  const events = timeline?.items ?? [];

  const scale = useMemo(() => {
    const times = events.map((e) => Date.parse(e.startAt)).filter((n) => Number.isFinite(n));
    if (times.length === 0) return null;
    const min = Math.min(...times);
    const max = Math.max(...times);
    const span = max - min || 1;
    return { min, max, x: (time) => 70 + ((time - min) / span) * (WIDTH - 140) };
  }, [events]);

  const columns = [
    { key: 'title', label: 'Evento' },
    { key: 'startAt', label: 'Data', render: (row) => formatDate(row.startAt) },
    { key: 'precision', label: 'Precisão' },
    { key: 'status', label: 'Status' },
    { key: 'confidence', label: 'Confiança' },
  ];

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Linha do tempo</h2>
        <p className="muted">Eventos com precisão temporal explícita. Data do evento, publicação, obtenção e importação nunca são confundidas.</p>
      </div>
      <div className="row gap">
        <${Select} value=${caseFilter} onChange=${setCaseFilter} placeholder="Todos os casos" options=${(cases?.items ?? []).map((c) => ({ value: c.id, label: c.title }))} />
        <${Button} variant="primary" onClick=${() => setEditing({ record: null })}>+ Novo evento<//>
      </div>
    </header>
    ${loading ? html`<${Spinner} />` : null}
    ${!loading && events.length === 0 ? html`<${EmptyState} title="Nenhum evento registrado" hint="Crie o primeiro evento com data, precisão e confiança." />` : null}
    ${scale
      ? html`<div className="timeline-wrap">
          <svg className="timeline-svg" viewBox=${`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Linha do tempo de eventos">
            <line x1="70" y1=${HEIGHT / 2} x2=${WIDTH - 70} y2=${HEIGHT / 2} className="timeline-axis" />
            ${[scale.min, (scale.min + scale.max) / 2, scale.max].map((time, i) => html`<g key=${i}>
              <line x1=${scale.x(time)} y1=${HEIGHT / 2 - 8} x2=${scale.x(time)} y2=${HEIGHT / 2 + 8} className="timeline-tick" />
              <text x=${scale.x(time)} y=${HEIGHT / 2 + 30} textAnchor="middle" className="timeline-label">${new Date(time).toLocaleDateString('pt-BR')}</text>
            </g>`)}
            ${events.map((event, i) => {
              const time = Date.parse(event.startAt);
              if (!Number.isFinite(time)) return null;
              const above = i % 2 === 0;
              const y = above ? HEIGHT / 2 - 50 - (i % 3) * 22 : HEIGHT / 2 + 50 + (i % 3) * 22;
              const approximate = ['approximate', 'year', 'month', 'unknown', 'range'].includes(event.precision);
              return html`<g key=${event.id} className="timeline-event" onClick=${() => setEditing({ record: event })}>
                <line x1=${scale.x(time)} y1=${HEIGHT / 2} x2=${scale.x(time)} y2=${y} className=${`timeline-stem ${approximate ? 'approx' : ''}`} />
                <circle cx=${scale.x(time)} cy=${y} r="6" className=${`timeline-dot ${approximate ? 'approx' : ''}`} />
                <text x=${scale.x(time)} y=${above ? y - 12 : y + 20} textAnchor="middle" className="timeline-label">
                  ${event.title.length > 34 ? `${event.title.slice(0, 34)}…` : event.title}
                </text>
              </g>`;
            })}
          </svg>
        </div>`
      : null}
    ${!loading && events.length
      ? html`<${DataTable} columns=${columns} rows=${events} onRowClick=${(row) => setEditing({ record: row })} />`
      : null}
    ${editing
      ? html`<${RecordForm} config=${EVENTS_CONFIG} record=${editing.record} onClose=${() => setEditing(null)} onSaved=${() => { setEditing(null); setNonce((n) => n + 1); }} />`
      : null}
  </section>`;
}
