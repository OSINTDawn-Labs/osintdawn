import React, { useMemo, useRef, useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Button, DataTable, EmptyState, Field, Modal, Select, Spinner, TextArea, TextInput, useAsync } from '../ui/components.js';
import { errorToast, toast } from '../state.js';

const WIDTH = 960;
const HEIGHT = 560;

// ------------------------------------------------------------- mind maps

function treeLayout(nodes, edges) {
  const children = new Map();
  const hasParent = new Set();
  for (const edge of edges) {
    if (!children.has(edge.from)) children.set(edge.from, []);
    children.get(edge.from).push(edge.to);
    hasParent.add(edge.to);
  }
  const roots = nodes.filter((n) => !hasParent.has(n.id));
  const positions = new Map();
  let cursor = 0;
  const walk = (id, depth) => {
    const node = nodes.find((n) => n.id === id);
    if (!node) return;
    const kids = children.get(id) ?? [];
    if (kids.length === 0) {
      positions.set(id, { x: 80 + depth * 200, y: 60 + cursor * 52 });
      cursor += 1;
      return;
    }
    const start = cursor;
    for (const kid of kids) walk(kid, depth + 1);
    const end = cursor - 1;
    positions.set(id, { x: 80 + depth * 200, y: 60 + ((start + end) / 2) * 52 });
  };
  for (const root of roots.length ? roots : nodes.slice(0, 1)) walk(root.id, 0);
  return positions;
}

export function MindMapsView() {
  const [nonce, setNonce] = useState(0);
  const { data, loading } = useAsync(() => api.get('/api/data/mindmaps?limit=200'), [nonce]);
  const [selectedId, setSelectedId] = useState(null);
  const [creating, setCreating] = useState(false);
  const maps = data?.items ?? [];
  const selected = maps.find((m) => m.id === selectedId) ?? null;

  return html`<section className="page page-full canvas-layout">
    <aside className="canvas-list">
      <div className="toolbar"><${Button} variant="primary" size="sm" onClick=${() => setCreating(true)}>+ Novo mapa<//></div>
      ${loading ? html`<${Spinner} />` : null}
      <ul className="record-list">
        ${maps.map(
          (map) => html`<li key=${map.id} className=${selectedId === map.id ? 'active' : ''}>
            <button onClick=${() => setSelectedId(map.id)}>
              <span className="record-primary">${map.title}</span>
              <span className="record-meta muted small">${(map.nodes ?? []).length} nós · ${map.layout}</span>
            </button>
          </li>`,
        )}
      </ul>
    </aside>
    <div className="canvas-main">
      ${selected
        ? html`<${MindMapEditor} key=${selected.id} map=${selected} onSaved=${() => setNonce((n) => n + 1)} />`
        : html`<${EmptyState} title="Selecione um mapa mental" hint="Nós podem referenciar entidades, evidências e fontes reais do workspace." />`}
    </div>
    ${creating ? html`<${NewCanvasModal} collection="mindmaps" onClose=${() => setCreating(false)} onCreated=${(doc) => { setCreating(false); setNonce((n) => n + 1); setSelectedId(doc.id); }} />` : null}
  </section>`;
}

function MindMapEditor({ map, onSaved }) {
  const [nodes, setNodes] = useState(map.nodes ?? []);
  const [edges, setEdges] = useState(map.edges ?? []);
  const [selected, setSelected] = useState(null);
  const [label, setLabel] = useState('');
  const [dirty, setDirty] = useState(false);
  const positions = useMemo(() => treeLayout(nodes, edges), [nodes, edges]);

  const addNode = (parentId = null) => {
    const id = crypto.randomUUID();
    setNodes((prev) => [...prev, { id, label: label || 'Novo nó', kind: 'concept' }]);
    if (parentId) setEdges((prev) => [...prev, { from: parentId, to: id }]);
    setLabel('');
    setSelected(id);
    setDirty(true);
  };

  const save = async () => {
    try {
      await api.patch(`/api/data/mindmaps/${map.id}`, { patch: { nodes, edges }, expectedVersion: map.version });
      setDirty(false);
      toast('Mapa mental salvo.');
      onSaved();
    } catch (err) {
      errorToast(err);
    }
  };

  return html`<div className="canvas-editor">
    <div className="canvas-toolbar">
      <${TextInput} value=${label} onChange=${setLabel} placeholder="Rótulo do novo nó…" />
      <${Button} onClick=${() => addNode(selected)}>+ Nó${selected ? ' filho' : ''}<//>
      <${Button} variant="primary" disabled=${!dirty} onClick=${save}>Salvar<//>
    </div>
    <svg viewBox=${`0 0 ${WIDTH} ${HEIGHT}`} className="canvas-svg" role="img" aria-label="Mapa mental">
      ${edges.map((edge, i) => {
        const a = positions.get(edge.from);
        const b = positions.get(edge.to);
        if (!a || !b) return null;
        return html`<path key=${i} d=${`M${a.x + 90},${a.y} C${a.x + 140},${a.y} ${b.x - 50},${b.y} ${b.x},${b.y}`} className="canvas-edge" />`;
      })}
      ${nodes.map((node) => {
        const pos = positions.get(node.id);
        if (!pos) return null;
        return html`<g key=${node.id} transform=${`translate(${pos.x},${pos.y})`} className=${`mind-node ${selected === node.id ? 'selected' : ''}`} onClick=${() => setSelected(node.id)}>
          <rect x="0" y="-16" rx="8" width="180" height="32" />
          <text x="10" y="5">${node.label.length > 26 ? `${node.label.slice(0, 26)}…` : node.label}</text>
        </g>`;
      })}
    </svg>
    ${selected
      ? html`<div className="canvas-inspector">
          <${Field} label="Rótulo do nó">
            <${TextInput} value=${nodes.find((n) => n.id === selected)?.label ?? ''} onChange=${(v) => { setNodes((prev) => prev.map((n) => (n.id === selected ? { ...n, label: v } : n))); setDirty(true); }} />
          <//>
          <${Button} variant="ghost" onClick=${() => { setNodes((prev) => prev.filter((n) => n.id !== selected)); setEdges((prev) => prev.filter((e) => e.from !== selected && e.to !== selected)); setSelected(null); setDirty(true); }}>Remover nó<//>
        </div>`
      : null}
  </div>`;
}

// ------------------------------------------------------------ whiteboard

const STICKY_COLORS = ['#245BFF', '#00D6C9', '#925CFF', '#FFC247', '#00F5B8', '#ff8ad8'];

export function WhiteboardView() {
  const [nonce, setNonce] = useState(0);
  const { data, loading } = useAsync(() => api.get('/api/data/whiteboards?limit=200'), [nonce]);
  const [selectedId, setSelectedId] = useState(null);
  const [creating, setCreating] = useState(false);
  const boards = data?.items ?? [];
  const selected = boards.find((b) => b.id === selectedId) ?? null;
  return html`<section className="page page-full canvas-layout">
    <aside className="canvas-list">
      <div className="toolbar"><${Button} variant="primary" size="sm" onClick=${() => setCreating(true)}>+ Novo quadro<//></div>
      ${loading ? html`<${Spinner} />` : null}
      <ul className="record-list">
        ${boards.map(
          (board) => html`<li key=${board.id} className=${selectedId === board.id ? 'active' : ''}>
            <button onClick=${() => setSelectedId(board.id)}>
              <span className="record-primary">${board.title}</span>
              <span className="record-meta muted small">${(board.elements ?? []).length} elementos</span>
            </button>
          </li>`,
        )}
      </ul>
    </aside>
    <div className="canvas-main">
      ${selected
        ? html`<${WhiteboardEditor} key=${selected.id} board=${selected} onSaved=${() => setNonce((n) => n + 1)} />`
        : html`<${EmptyState} title="Selecione um quadro" hint="Sticky notes, formas e referências a objetos reais do workspace." />`}
    </div>
    ${creating ? html`<${NewCanvasModal} collection="whiteboards" onClose=${() => setCreating(false)} onCreated=${(doc) => { setCreating(false); setNonce((n) => n + 1); setSelectedId(doc.id); }} />` : null}
  </section>`;
}

function WhiteboardEditor({ board, onSaved }) {
  const [elements, setElements] = useState(board.elements ?? []);
  const [text, setText] = useState('');
  const [dirty, setDirty] = useState(false);
  const [drag, setDrag] = useState(null);
  const svgRef = useRef(null);
  const colorIndex = elements.length % STICKY_COLORS.length;

  const addSticky = () => {
    if (!text.trim()) return;
    setElements((prev) => [...prev, { id: crypto.randomUUID(), type: 'sticky', x: 60 + (prev.length % 5) * 180, y: 60 + Math.floor(prev.length / 5) * 140, text, color: STICKY_COLORS[colorIndex] }]);
    setText('');
    setDirty(true);
  };

  const onPointerMove = (event) => {
    if (!drag) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const y = ((event.clientY - rect.top) / rect.height) * HEIGHT;
    setElements((prev) => prev.map((el) => (el.id === drag.id ? { ...el, x: x - drag.dx, y: y - drag.dy } : el)));
    setDirty(true);
  };

  const save = async () => {
    try {
      await api.patch(`/api/data/whiteboards/${board.id}`, { patch: { elements, viewport: { width: WIDTH, height: HEIGHT } }, expectedVersion: board.version });
      setDirty(false);
      toast('Quadro salvo.');
      onSaved();
    } catch (err) {
      errorToast(err);
    }
  };

  const startDrag = (event, el) => {
    const rect = svgRef.current.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const py = ((event.clientY - rect.top) / rect.height) * HEIGHT;
    setDrag({ id: el.id, dx: px - el.x, dy: py - el.y });
  };

  return html`<div className="canvas-editor">
    <div className="canvas-toolbar">
      <${TextInput} value=${text} onChange=${setText} placeholder="Texto do sticky note…" />
      <${Button} onClick=${addSticky}>+ Sticky<//>
      <${Button} variant="primary" disabled=${!dirty} onClick=${save}>Salvar<//>
    </div>
    <svg
      ref=${svgRef}
      viewBox=${`0 0 ${WIDTH} ${HEIGHT}`}
      className="canvas-svg"
      role="img"
      aria-label="Whiteboard"
      onPointerMove=${onPointerMove}
      onPointerUp=${() => setDrag(null)}
      onPointerLeave=${() => setDrag(null)}
    >
      ${elements.map((el) =>
        el.type === 'sticky'
          ? html`<g key=${el.id} transform=${`translate(${el.x},${el.y})`} className="sticky" onPointerDown=${(event) => startDrag(event, el)}>
              <rect width="160" height="110" rx="6" fill=${el.color} opacity="0.9" />
              ${wrapText(el.text, 20).map((line, i) => html`<text key=${i} x="10" y=${24 + i * 18} className="sticky-text">${line}</text>`)}
            </g>`
          : null,
      )}
    </svg>
    <p className="muted small">${elements.length} elemento(s). Arraste os stickies para reposicionar; salve para persistir.</p>
  </div>`;
}

function wrapText(text, max) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > max) {
      if (current) lines.push(current);
      current = word;
    } else {
      current = `${current} ${word}`.trim();
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 5);
}

function NewCanvasModal({ collection, onClose, onCreated }) {
  const [title, setTitle] = useState('');
  const create = async () => {
    try {
      const payload = collection === 'mindmaps' ? { title, nodes: [{ id: crypto.randomUUID(), label: title || 'Raiz', kind: 'concept' }], edges: [], layout: 'hierarchical' } : { title, elements: [], viewport: {} };
      const doc = await api.post(`/api/data/${collection}`, payload);
      onCreated(doc);
    } catch (err) {
      errorToast(err);
    }
  };
  return html`<${Modal} title="Novo documento visual" onClose=${onClose} footer=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} variant="primary" onClick=${create}>Criar<//>`}>
    <${Field} label="Título"><${TextInput} value=${title} onChange=${setTitle} /><//>
  <//>`;
}
