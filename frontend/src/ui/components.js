import React, { useEffect, useId, useRef, useState } from 'react';
import { html } from './html.js';
import { t } from '../i18n.js';

// ------------------------------------------------------------------ icons

const ICONS = {
  dashboard: 'M3 3h7v7H3zM14 3h7v4h-7zM14 10h7v11h-7zM3 13h7v8H3z',
  workspace: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17l9 5 9-5',
  case: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z',
  source: 'M4 4h11a3 3 0 013 3v13H7a3 3 0 01-3-3V4zM8 8h6M8 12h6M8 16h4',
  evidence: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM9 12l2 2 4-4',
  entity: 'M16 20v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2M9.5 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 20v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8',
  graph: 'M6 7a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM18 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM8 20a2.5 2.5 0 100-5 2.5 2.5 0 000 5zM8.2 6.5l7.6 3M7.2 15.5l1-6',
  knowledge: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h6M9 16h6',
  mindmap: 'M6 5a3 3 0 100 6 3 3 0 000-6zM18 3a3 3 0 100 6 3 3 0 000-6zM18 15a3 3 0 100 6 3 3 0 000-6zM8.5 9.5L16 6M8.5 10.5L16 17',
  whiteboard: 'M3 4h18v13H3zM8 21h8M12 17v4M7 8h4M7 12h8',
  timeline: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  analysis: 'M9 3h6v4h4v6h-4v8H9v-8H5V7h4z',
  datalab: 'M3 4h18v16H3zM3 9h18M3 14h18M9 9v11M15 9v11',
  tools: 'M14.7 6.3a4 4 0 015.3 5.3L7.5 24 0 16.5 12.4 4M5 19l-1 1',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3',
  tasks: 'M4 5h16v16H4zM8 12l2.5 2.5L16 9M4 2h16',
  reports: 'M6 2h9l5 5v15H6zM15 2v5h5M9 12h7M9 16h7M9 8h3',
  audit: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM8.5 11.5l2.5 2.5 4.5-4.5',
  governance: 'M12 3v18M3 21h18M5 7l7-4 7 4M7 7v8M12 7v8M17 7v8M5 15h14',
  backup: 'M3 6h18v5H3zM5 11h14v10H5zM10 15h4',
  settings: 'M12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM19.4 15a1.7 1.7 0 00.3 1.9l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.9-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.9.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.9 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.9l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.9.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.9-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.9V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 018 0v4',
  unlock: 'M5 11h14v10H5zM8 11V7a4 4 0 017.5-2',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6',
  download: 'M12 3v12M6 9l6 6 6-6M4 21h16',
  upload: 'M12 21V9M6 15l6-6 6 6M4 3h16',
  x: 'M6 6l12 12M18 6L6 18',
  sun: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v3M12 20v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M1 12h3M20 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1',
  moon: 'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z',
  alert: 'M12 3l10 18H2L12 3zM12 9v5M12 17v.5',
  check: 'M4 12l5 5L20 6',
  chevron: 'M9 6l6 6-6 6',
  command: 'M9 3a3 3 0 013 3v12a3 3 0 11-3-3h6a3 3 0 11-3 3V6a3 3 0 013-3 3 3 0 013 3 3 3 0 01-3 3H6a3 3 0 11-3-3 3 3 0 013-3',
  file: 'M6 2h9l5 5v15H6zM15 2v5h5',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
};

export function Icon({ name, size = 18 }) {
  const path = ICONS[name] ?? ICONS.file;
  return html`<svg width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${path} /></svg>`;
}

// ------------------------------------------------------------- primitives

export function Button({ variant = 'default', size = 'md', disabled = false, onClick = null, title = null, type = 'button', children }) {
  return html`<button type=${type} className=${`btn btn-${variant} btn-${size}`} disabled=${disabled} onClick=${onClick} title=${title ?? ''}>${children}</button>`;
}

export function IconButton({ icon, label, onClick, disabled = false }) {
  return html`<button type="button" className="icon-btn" aria-label=${label} title=${label} disabled=${disabled} onClick=${onClick}><${Icon} name=${icon} /></button>`;
}

export function Badge({ tone = 'neutral', children }) {
  return html`<span className=${`badge badge-${tone}`}>${children}</span>`;
}

export function Spinner() {
  return html`<span className="spinner" role="status" aria-label=${t('state.loading')}></span>`;
}

export function Field({ label, hint = null, error = null, children }) {
  return html`<label className="field">
    <span className="field-label">${label}</span>
    ${children}
    ${hint && !error ? html`<span className="field-hint">${hint}</span>` : null}
    ${error ? html`<span className="field-error" role="alert">${error}</span>` : null}
  </label>`;
}

export function TextInput({ value, onChange, placeholder = '', type = 'text', disabled = false, required = false, name = '' }) {
  return html`<input className="input" name=${name} type=${type} value=${value ?? ''} disabled=${disabled} required=${required} placeholder=${placeholder} onChange=${(e) => onChange(e.target.value)} />`;
}

export function TextArea({ value, onChange, rows = 6, placeholder = '', disabled = false, mono = false }) {
  return html`<textarea className=${`input textarea ${mono ? 'mono' : ''}`} rows=${rows} value=${value ?? ''} disabled=${disabled} placeholder=${placeholder} onChange=${(e) => onChange(e.target.value)}></textarea>`;
}

export function Select({ value, onChange, options, disabled = false, placeholder = null }) {
  return html`<select className="input" value=${value ?? ''} disabled=${disabled} onChange=${(e) => onChange(e.target.value)}>
    ${placeholder ? html`<option value="">${placeholder}</option>` : null}
    ${options.map((option) => html`<option key=${option.value} value=${option.value}>${option.label}</option>`)}
  </select>`;
}

export function Checkbox({ checked, onChange, label }) {
  return html`<label className="checkbox"><input type="checkbox" checked=${!!checked} onChange=${(e) => onChange(e.target.checked)} /> ${label}</label>`;
}

// --------------------------------------------------------------- overlays

export function Modal({ title, onClose, children, footer = null, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    ref.current?.querySelector('input, textarea, select, button')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return html`<div className="modal-backdrop" onMouseDown=${(e) => e.target === e.currentTarget && onClose()}>
    <div className=${`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label=${title} ref=${ref}>
      <header className="modal-head">
        <h2>${title}</h2>
        <${IconButton} icon="x" label=${t('action.close')} onClick=${onClose} />
      </header>
      <div className="modal-body">${children}</div>
      ${footer ? html`<footer className="modal-foot">${footer}</footer>` : null}
    </div>
  </div>`;
}

export function ConfirmDialog({ title, message, confirmLabel = t('action.confirm'), destructive = false, onConfirm, onCancel }) {
  return html`<${Modal}
    title=${title}
    onClose=${onCancel}
    footer=${html`<${Button} onClick=${onCancel}>${t('action.cancel')}<//><${Button} variant=${destructive ? 'danger' : 'primary'} onClick=${onConfirm}>${confirmLabel}<//>`}
  >
    <p>${message}</p>
  <//>`;
}

// ----------------------------------------------------------------- tables

export function DataTable({ columns, rows, onRowClick = null, empty = t('state.empty') }) {
  if (!rows || rows.length === 0) return html`<${EmptyState} title=${empty} />`;
  return html`<div className="table-wrap">
    <table className="table">
      <thead><tr>${columns.map((col) => html`<th key=${col.key} scope="col">${col.label}</th>`)}</tr></thead>
      <tbody>
        ${rows.map((row, index) => html`<tr
          key=${row.id ?? index}
          className=${onRowClick ? 'clickable' : ''}
          onClick=${onRowClick ? () => onRowClick(row) : null}
        >
          ${columns.map((col) => html`<td key=${col.key}>${col.render ? col.render(row) : row[col.key] ?? ''}</td>`)}
        </tr>`)}
      </tbody>
    </table>
  </div>`;
}

export function EmptyState({ title, hint = null, action = null }) {
  return html`<div className="empty-state">
    <${Icon} name="search" size=${28} />
    <h3>${title}</h3>
    ${hint ? html`<p>${hint}</p>` : null}
    ${action}
  </div>`;
}

export function Tabs({ tabs, active, onChange }) {
  return html`<div className="tabs" role="tablist">
    ${tabs.map((tab) => html`<button key=${tab.id} role="tab" aria-selected=${active === tab.id} className=${`tab ${active === tab.id ? 'active' : ''}`} onClick=${() => onChange(tab.id)}>${tab.label}</button>`)}
  </div>`;
}

export function Toasts({ toasts }) {
  return html`<div className="toasts" aria-live="polite">
    ${toasts.map((toast) => html`<div key=${toast.id} className=${`toast toast-${toast.tone}`}>${toast.message}</div>`)}
  </div>`;
}

export function MarkdownView({ renderedHtml, className = '' }) {
  // The HTML comes from the server-side escape-first renderer (shared/markdown.mjs).
  return html`<div className=${`markdown ${className}`} dangerouslySetInnerHTML=${{ __html: renderedHtml }}></div>`;
}

export function JsonView({ value }) {
  return html`<pre className="json-view">${JSON.stringify(value, null, 2)}</pre>`;
}

export function useAsync(loader, deps = []) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    Promise.resolve()
      .then(loader)
      .then((data) => alive && setState({ loading: false, data, error: null }))
      .catch((error) => alive && setState({ loading: false, data: null, error }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);
  return { ...state, reload: () => setNonce((n) => n + 1) };
}

export function useDebounced(value, delay = 250) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
