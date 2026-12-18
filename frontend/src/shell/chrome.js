import React, { useEffect, useMemo, useRef, useState } from 'react';
import { html } from '../ui/html.js';
import { Icon, IconButton } from '../ui/components.js';
import { t } from '../i18n.js';
import { NAV_GROUPS, NAV_ITEMS } from '../modules/registry.js';
import { setView, toggleTheme, store } from '../state.js';

export function BrandMark({ compact = false }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [compact]);
  if (compact) {
    return failed
      ? html`<span className="brand-glyph" aria-label="OSINTDawn">O</span>`
      : html`<img className="brand-symbol" src="/brand/source/osintdawn-simbolo.webp" alt="Símbolo OSINTDawn" onError=${() => setFailed(true)} />`;
  }
  return failed
    ? html`<span className="brand-wordmark">OSINT<span>Dawn</span></span>`
    : html`<img className="brand-logo" src="/brand/source/osintdawn-logo-completo.webp" alt="OSINTDawn" onError=${() => setFailed(true)} />`;
}

export function Sidebar({ app, locked }) {
  return html`<aside className="sidebar" aria-label="Navegação principal">
    <div className="sidebar-brand">
      <${BrandMark} compact=${true} />
      <div className="sidebar-brand-text">
        <strong>OSINT<span>Dawn</span></strong>
        <small>${t('app.tagline')}</small>
      </div>
    </div>
    <nav className="sidebar-nav">
      ${NAV_GROUPS.map(
        (group) => html`<div className="nav-group" key=${group.id}>
          <div className="nav-group-label">${t(group.labelKey)}</div>
          ${group.items.map(
            (item) => html`<button
              key=${item.id}
              className=${`nav-item ${app.view === item.id ? 'active' : ''}`}
              aria-current=${app.view === item.id ? 'page' : undefined}
              disabled=${locked && !['workspaces', 'settings'].includes(item.id)}
              onClick=${() => setView(item.id)}
            >
              <${Icon} name=${item.icon} />
              <span>${t(item.labelKey)}</span>
            </button>`,
          )}
        </div>`,
      )}
    </nav>
  </aside>`;
}

export function TopBar({ app }) {
  const item = NAV_ITEMS.find((i) => i.id === app.view);
  return html`<header className="topbar">
    <div className="topbar-title">
      <${Icon} name=${item?.icon ?? 'dashboard'} />
      <h1>${item ? t(item.labelKey) : t('nav.dashboard')}</h1>
    </div>
    <div className="topbar-actions">
      <button className="search-trigger" onClick=${() => store.set({ commandOpen: true })} aria-label="Abrir paleta de comandos">
        <${Icon} name="search" />
        <span>${t('action.search')}…</span>
        <kbd>Ctrl K</kbd>
      </button>
      <${IconButton} icon=${app.theme === 'dark' ? 'sun' : 'moon'} label=${t('command.theme')} onClick=${toggleTheme} />
      ${app.status?.workspace
        ? html`<span className="workspace-chip" title="Workspace aberto"><${Icon} name="lock" size=${14} /> ${app.status.workspace.name}</span>`
        : html`<span className="workspace-chip muted"><${Icon} name="unlock" size=${14} /> ${t('state.locked')}</span>`}
    </div>
  </header>`;
}

export function StatusBar({ app }) {
  return html`<footer className="statusbar">
    <span className="status-item"><span className="status-dot" /> ${t('app.offline')}</span>
    <span className="status-item">${t('app.localOnly')}</span>
    ${app.status?.workspace ? html`<span className="status-item">${app.status.workspace.name}</span>` : null}
    ${app.status?.workspace?.integrityWarning
      ? html`<span className="status-item danger"><${Icon} name="alert" size=${14} /> ${app.status.workspace.integrityWarning}</span>`
      : null}
    <span className="status-spacer" />
    <span className="status-item">OSINTDawn v${app.status?.appVersion ?? '…'}</span>
  </footer>`;
}

export function CommandPalette({ app }) {
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);
  useEffect(() => {
    if (app.commandOpen) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [app.commandOpen]);
  const actions = useMemo(
    () => [
      { id: 'theme', label: t('command.theme'), run: toggleTheme, icon: 'sun' },
      { id: 'lock', label: t('command.lock'), run: () => store.set({ view: 'workspaces' }), icon: 'lock' },
      ...NAV_ITEMS.map((item) => ({ id: item.id, label: t(item.labelKey), run: () => setView(item.id), icon: item.icon })),
    ],
    [],
  );
  if (!app.commandOpen) return null;
  const filtered = actions.filter((action) => action.label.toLowerCase().includes(query.toLowerCase()));
  const close = () => store.set({ commandOpen: false });
  const run = (action) => {
    action.run();
    close();
  };
  return html`<div className="command-backdrop" onMouseDown=${(e) => e.target === e.currentTarget && close()}>
    <div className="command" role="dialog" aria-modal="true" aria-label="Paleta de comandos">
      <input
        ref=${inputRef}
        className="command-input"
        placeholder=${t('command.placeholder')}
        value=${query}
        onChange=${(e) => setQuery(e.target.value)}
        onKeyDown=${(e) => {
          if (e.key === 'Escape') close();
          if (e.key === 'Enter' && filtered[0]) run(filtered[0]);
        }}
      />
      <ul className="command-list">
        ${filtered.slice(0, 12).map(
          (action) => html`<li key=${action.id}>
            <button onClick=${() => run(action)}><${Icon} name=${action.icon} /> ${action.label}</button>
          </li>`,
        )}
        ${filtered.length === 0 ? html`<li className="command-empty">${t('state.empty')}</li>` : null}
      </ul>
    </div>
  </div>`;
}
