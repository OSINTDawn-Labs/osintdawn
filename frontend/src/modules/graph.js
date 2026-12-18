import React, { useMemo, useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, EmptyState, Field, Select, Spinner, TextArea, TextInput, useAsync } from '../ui/components.js';
import { errorToast, toast } from '../state.js';

const WIDTH = 1000;
const HEIGHT = 620;

const TYPE_COLORS = {
  person: '#00E5FF',
  organization: '#925CFF',
  company: '#245BFF',
  domain: '#00D6C9',
  website: '#00F5B8',
  address: '#FFC247',
  document: '#7aa7ff',
  account: '#ff8ad8',
  event: '#ffb86b',
  asset: '#9ef0c0',
  location: '#ffd479',
  other: '#8fa3bf',
};

function layout(nodes, edges) {
  const n = nodes.length;
  if (n === 0) return [];
  const positions = nodes.map((node, i) => ({
    ...node,
    x: WIDTH / 2 + Math.cos((i / n) * 2 * Math.PI) * Math.min(WIDTH, HEIGHT) * 0.35,
    y: HEIGHT / 2 + Math.sin((i / n) * 2 * Math.PI) * Math.min(WIDTH, HEIGHT) * 0.35,
    vx: 0,
    vy: 0,
  }));
  const byId = new Map(positions.map((p) => [p.id, p]));
  const links = edges.filter((e) => byId.has(e.from) && byId.has(e.to));
  for (let tick = 0; tick < 160; tick += 1) {
    const k = Math.sqrt((WIDTH * HEIGHT) / (n + 1)) * 0.55;
    for (let i = 0; i < n; i += 1) {
      for (let j = i + 1; j < n; j += 1) {
        const a = positions[i];
        const b = positions[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        const d = Math.hypot(dx, dy) || 1;
        const force = (k * k) / d;
        dx /= d;
        dy /= d;
        a.vx += dx * force;
        a.vy += dy * force;
        b.vx -= dx * force;
        b.vy -= dy * force;
      }
    }
    for (const link of links) {
      const a = byId.get(link.from);
      const b = byId.get(link.to);
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const force = ((d * d) / k) * 0.05;
      dx /= d;
      dy /= d;
      a.vx += dx * force;
      a.vy += dy * force;
      b.vx -= dx * force;
      b.vy -= dy * force;
    }
    for (const p of positions) {
      p.x += Math.max(-30, Math.min(30, p.vx));
      p.y += Math.max(-30, Math.min(30, p.vy));
      p.vx *= 0.85;
      p.vy *= 0.85;
      p.x = Math.max(60, Math.min(WIDTH - 60, p.x));
      p.y = Math.max(40, Math.min(HEIGHT - 40, p.y));
    }
  }
  return positions;
}

export function LinkAnalysisView() {
  const [nonce, setNonce] = useState(0);
  const { data: entitiesPage, loading } = useAsync(() => api.get('/api/data/entities?limit=1000'), [nonce]);
  const { data: relPage } = useAsync(() => api.get('/api/data/relationships?limit=1000'), [nonce]);
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);
  const entities = entitiesPage?.items ?? [];
  const relationships = relPage?.items ?? [];

  const nodes = useMemo(() => entities.map((e) => ({ id: e.id, label: e.name, type: e.type, entity: e })), [entities]);
  const edges = useMemo(
    () => relationships.map((r) => ({ id: r.id, from: r.fromId, to: r.toId, kind: r.kind, relationship: r })),
    [relationships],
  );
  const positioned = useMemo(() => layout(nodes, edges), [nodes, edges]);
  const byId = useMemo(() => new Map(positioned.map((p) => [p.id, p])), [positioned]);

  const selectedEntity = entities.find((e) => e.id === selected) ?? null;
  const selectedEdges = relationships.filter((r) => r.fromId === selected || r.toId === selected);
  const reload = () => setNonce((n) => n + 1);

  const removeRelationship = async (id) => {
    try {
      await api.del(`/api/data/relationships/${id}`);
      toast('Relação removida.');
      reload();
    } catch (err) {
      errorToast(err);
    }
  };

  return html`<section className="page page-full graph-layout">
    <div className="graph-canvas">
      <header className="page-head compact">
        <div>
          <h2>Link Analysis</h2>
          <p className="muted">Relações declaradas entre entidades, com a fonte de cada aresta. Estatísticas de rede são descritivas, nunca juízo de culpa.</p>
        </div>
        <${Button} variant="primary" onClick=${() => setCreating(true)} disabled=${entities.length < 2}>+ Nova relação<//>
      </header>
      ${loading ? html`<${Spinner} />` : null}
      ${!loading && entities.length === 0
        ? html`<${EmptyState} title="Sem entidades" hint="Cadastre entidades para começar a mapear relações." />`
        : html`<svg className="graph-svg" viewBox=${`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Grafo de relacionamentos">
            <g className="graph-edges">
              ${edges.map((edge) => {
                const a = byId.get(edge.from);
                const b = byId.get(edge.to);
                if (!a || !b) return null;
                return html`<line key=${edge.id} x1=${a.x} y1=${a.y} x2=${b.x} y2=${b.y} className="graph-edge" />`;
              })}
            </g>
            <g className="graph-nodes">
              ${positioned.map(
                (node) => html`<g key=${node.id} className=${`graph-node ${selected === node.id ? 'selected' : ''}`} transform=${`translate(${node.x},${node.y})`} onClick=${() => setSelected(node.id)} tabindex="0" role="button" aria-label=${node.label}>
                  <circle r="16" fill=${TYPE_COLORS[node.type] ?? TYPE_COLORS.other} />
                  <text y="32" textAnchor="middle">${node.label.length > 26 ? `${node.label.slice(0, 26)}…` : node.label}</text>
                </g>`,
              )}
            </g>
          </svg>`}
    </div>

    <aside className="graph-side">
      ${selectedEntity
        ? html`<>
            <h3>${selectedEntity.name}</h3>
            <p><${Badge}>${selectedEntity.type}<//> <${Badge} tone="neutral">confiança: ${selectedEntity.confidence}<//></p>
            <p className="muted small">${selectedEntity.description || 'Sem descrição.'}</p>
            <h4>Relações (${selectedEdges.length})</h4>
            <ul className="relationship-list">
              ${selectedEdges.map((rel) => {
                const other = entities.find((e) => e.id === (rel.fromId === selected ? rel.toId : rel.fromId));
                return html`<li key=${rel.id}>
                  <div>
                    <strong>${rel.kind}</strong>
                    <span className="muted small"> ${rel.fromId === selected ? '→' : '←'} ${other?.name ?? rel.fromId === selected ? rel.toId : rel.fromId}</span>
                    <div className="muted small">${rel.status} · confiança ${rel.confidence}</div>
                  </div>
                  <button className="icon-text danger" onClick=${() => removeRelationship(rel.id)}>remover</button>
                </li>`;
              })}
              ${selectedEdges.length === 0 ? html`<li className="muted small">Nenhuma relação.</li>` : null}
            </ul>
          </>`
        : html`<${EmptyState} title="Selecione um nó" hint="Clique em uma entidade no grafo para ver suas relações." />`}
    </aside>

    ${creating
      ? html`<${RelationshipModal} entities=${entities} defaultFrom=${selected} onClose=${() => setCreating(false)} onSaved=${() => { setCreating(false); reload(); }} />`
      : null}
  </section>`;
}

function RelationshipModal({ entities, defaultFrom, onClose, onSaved }) {
  const [form, setForm] = useState({ fromId: defaultFrom ?? '', toId: '', kind: '', description: '', confidence: 'unknown', status: 'asserted' });
  const [error, setError] = useState(null);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const submit = async () => {
    if (!form.fromId || !form.toId || !form.kind.trim()) return setError('Preencha origem, destino e tipo de relação.');
    try {
      await api.post('/api/data/relationships', {
        ...form,
        fromCollection: 'entities',
        toCollection: 'entities',
        epistemology: 'assessed',
        directed: true,
      });
      toast('Relação criada.');
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  };
  const options = entities.map((e) => ({ value: e.id, label: e.name }));
  return html`<div className="modal-backdrop" onMouseDown=${(e) => e.target === e.currentTarget && onClose()}>
    <div className="modal" role="dialog" aria-modal="true" aria-label="Nova relação">
      <header className="modal-head"><h2>Nova relação</h2><button className="icon-btn" onClick=${onClose} aria-label="Fechar">✕</button></header>
      <div className="modal-body form-grid">
        <${Field} label="Origem"><${Select} value=${form.fromId} onChange=${set('fromId')} options=${options} placeholder="Selecione" /><//>
        <${Field} label="Destino"><${Select} value=${form.toId} onChange=${set('toId')} options=${options} placeholder="Selecione" /><//>
        <${Field} label="Tipo de relação"><${TextInput} value=${form.kind} onChange=${set('kind')} placeholder="ex.: sócio, fornecedor, menciona" /><//>
        <${Field} label="Confiança"><${Select} value=${form.confidence} onChange=${set('confidence')} options=${['unknown', 'low', 'medium', 'high'].map((v) => ({ value: v, label: v }))} /><//>
        <${Field} label="Status"><${Select} value=${form.status} onChange=${set('status')} options=${['asserted', 'hypothetical', 'disputed', 'refuted'].map((v) => ({ value: v, label: v }))} /><//>
        <${Field} label="Descrição / justificativa"><${TextArea} value=${form.description} onChange=${set('description')} /><//>
        ${error ? html`<p className="form-error">${error}</p>` : null}
      </div>
      <footer className="modal-foot"><${Button} onClick=${onClose}>Cancelar<//><${Button} variant="primary" onClick=${submit}>Criar relação<//></footer>
    </div>
  </div>`;
}
