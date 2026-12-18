import React, { useEffect, useMemo, useRef, useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, ConfirmDialog, EmptyState, Field, MarkdownView, Spinner, Tabs, TextInput, useAsync, useDebounced } from '../ui/components.js';
import { errorToast, toast } from '../state.js';

const EMPTY = { title: '', content: '', tags: [], folder: '' };

export function KnowledgeView() {
  const [nonce, setNonce] = useState(0);
  const { data: notesPage, loading } = useAsync(() => api.get('/api/data/notes?limit=500'), [nonce]);
  const { data: tags } = useAsync(() => api.get('/api/kb/tags'), [nonce]);
  const { data: broken } = useAsync(() => api.get('/api/kb/broken'), [nonce]);
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(EMPTY);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('');
  const [mode, setMode] = useState('split');
  const [tagFilter, setTagFilter] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const versionRef = useRef(null);
  const saveTimer = useRef(null);

  const notes = notesPage?.items ?? [];
  const selected = notes.find((n) => n.id === selectedId) ?? null;
  const debouncedContent = useDebounced(draft.content, 350);
  const { data: preview } = useAsync(
    () => (debouncedContent ? api.post('/api/markdown', { text: debouncedContent }) : Promise.resolve({ html: '' })),
    [debouncedContent],
  );
  const { data: backlinks, reload: reloadBacklinks } = useAsync(
    () => (selectedId ? api.get(`/api/kb/backlinks/${selectedId}`) : Promise.resolve([])),
    [selectedId, nonce],
  );

  const filtered = useMemo(
    () =>
      notes.filter(
        (note) =>
          (!filter || `${note.title} ${note.content ?? ''}`.toLowerCase().includes(filter.toLowerCase())) &&
          (!tagFilter || (note.tags ?? []).includes(tagFilter)),
      ),
    [notes, filter, tagFilter],
  );

  const select = (note) => {
    if (dirty && !confirm('Descartar alterações não salvas?')) return;
    setSelectedId(note.id);
    setDraft({ title: note.title, content: note.content ?? '', tags: note.tags ?? [], folder: note.folder ?? '' });
    versionRef.current = note.version;
    setDirty(false);
  };

  const create = async () => {
    try {
      const note = await api.post('/api/data/notes', { title: 'Nova nota' });
      setNonce((n) => n + 1);
      setSelectedId(note.id);
      setDraft({ title: note.title, content: '', tags: [], folder: '' });
      versionRef.current = note.version;
      setDirty(false);
    } catch (err) {
      errorToast(err);
    }
  };

  const save = async ({ silent = false } = {}) => {
    if (!selectedId || !dirty) return;
    setSaving(true);
    try {
      const updated = await api.patch(`/api/data/notes/${selectedId}`, {
        patch: { title: draft.title, content: draft.content, tags: draft.tags, folder: draft.folder },
        expectedVersion: versionRef.current,
      });
      versionRef.current = updated.version;
      setDirty(false);
      if (!silent) toast('Nota salva.');
      setNonce((n) => n + 1);
      reloadBacklinks();
    } catch (err) {
      errorToast(err);
    } finally {
      setSaving(false);
    }
  };

  // Autosave: edits are persisted after 1.8s of inactivity.
  useEffect(() => {
    if (!dirty) return undefined;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => save({ silent: true }), 1800);
    return () => clearTimeout(saveTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, dirty]);

  const remove = async () => {
    try {
      await api.del(`/api/data/notes/${selectedId}`);
      setDeleting(false);
      setSelectedId(null);
      setDraft(EMPTY);
      setNonce((n) => n + 1);
      toast('Nota excluída.');
    } catch (err) {
      errorToast(err);
    }
  };

  const update = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setDirty(true);
  };

  const openWikilink = (target) => {
    const note = notes.find((n) => n.title.toLowerCase() === String(target).toLowerCase());
    if (note) select(note);
    else toast(`Nota não encontrada: ${target}`, 'warning');
  };

  return html`<section className="page page-full kb-layout">
    <aside className="kb-sidebar">
      <div className="kb-sidebar-head">
        <${Button} variant="primary" size="sm" onClick=${create}>+ Nova nota<//>
        <${TextInput} value=${filter} onChange=${setFilter} placeholder="Filtrar notas…" />
      </div>
      <div className="tag-cloud">
        ${(tags ?? []).map((tag) => html`<button key=${tag.name} className=${`tag-chip ${tagFilter === tag.name ? 'active' : ''}`} onClick=${() => setTagFilter(tagFilter === tag.name ? null : tag.name)}>#${tag.name} <span>${tag.count}</span></button>`)}
      </div>
      ${loading ? html`<${Spinner} />` : null}
      <ul className="note-list">
        ${filtered.map(
          (note) => html`<li key=${note.id}>
            <button className=${`note-item ${note.id === selectedId ? 'active' : ''}`} onClick=${() => select(note)}>
              <span className="note-title">${note.title}</span>
              <span className="note-meta">${note.folder || 'raiz'} · v${note.version}</span>
            </button>
          </li>`,
        )}
        ${filtered.length === 0 && !loading ? html`<li className="muted small">Nenhuma nota.</li>` : null}
      </ul>
      ${(broken ?? []).length
        ? html`<div className="kb-broken">
            <h4>Links quebrados</h4>
            ${broken.slice(0, 10).map((b, i) => html`<p key=${i} className="small muted">“${b.targetRaw}” em ${b.noteTitle}</p>`)}
          </div>`
        : null}
    </aside>

    <div className="kb-main">
      ${selected
        ? html`<>
            <div className="kb-toolbar">
              <${TextInput} value=${draft.title} onChange=${(v) => update({ title: v })} placeholder="Título da nota" />
              <${Tabs} tabs=${[{ id: 'edit', label: 'Editar' }, { id: 'split', label: 'Dividido' }, { id: 'preview', label: 'Prévia' }]} active=${mode} onChange=${setMode} />
              <${Button} variant="primary" disabled=${!dirty || saving} onClick=${() => save()}>${saving ? 'Salvando…' : dirty ? 'Salvar' : 'Salvo'}<//>
              <${Button} variant="ghost" onClick=${() => setDeleting(true)}>Excluir<//>
            </div>
            <div className="kb-editor-grid">
              ${mode !== 'preview'
                ? html`<textarea
                    className="kb-editor"
                    value=${draft.content}
                    placeholder="Escreva em Markdown. Use [[Nome da nota]] ou [[entity:UUID]] para criar links."
                    onChange=${(e) => update({ content: e.target.value })}
                  ></textarea>`
                : null}
              ${mode !== 'edit'
                ? html`<div className="kb-preview" onClick=${(e) => {
                    const target = e.target.closest('[data-wikilink]');
                    if (target) openWikilink(target.getAttribute('data-wikilink'));
                  }}>
                    <${MarkdownView} renderedHtml=${preview?.html ?? ''} />
                  </div>`
                : null}
            </div>
          </>`
        : html`<${EmptyState} title="Selecione ou crie uma nota" hint="A base de conhecimento conecta notas, evidências, fontes e entidades por wikilinks e backlinks." />`}
    </div>

    <aside className="kb-context">
      <h3>Propriedades</h3>
      ${selected
        ? html`<dl className="detail-grid one">
            <div><dt>Pasta</dt><dd><${TextInput} value=${draft.folder} onChange=${(v) => update({ folder: v })} placeholder="raiz" /></dd></div>
            <div><dt>Tags</dt><dd><${TextInput} value=${(draft.tags ?? []).join(', ')} onChange=${(v) => update({ tags: v.split(',').map((s) => s.trim()).filter(Boolean) })} placeholder="osint, fonte" /></dd></div>
            <div><dt>Criada em</dt><dd>${new Date(selected.createdAt).toLocaleString('pt-BR')}</dd></div>
            <div><dt>Versão</dt><dd>${selected.version}</dd></div>
          </dl>
          <h3>Backlinks</h3>
          ${(backlinks ?? []).length === 0
            ? html`<p className="muted small">Nenhuma nota aponta para esta.</p>`
            : html`<ul className="backlink-list">${(backlinks ?? []).map((b) => html`<li key=${b.noteId}><button className="link" onClick=${() => { const note = notes.find((n) => n.id === b.noteId); if (note) select(note); }}>${b.noteTitle}</button></li>`)}</ul>`}`
        : html`<p className="muted small">Nenhuma nota selecionada.</p>`}
    </aside>
    ${deleting ? html`<${ConfirmDialog} title="Excluir nota" message="A nota, suas versões e links de saída serão removidos. Backlinks de outras notas passarão a apontar para um alvo inexistente. Esta ação não pode ser desfeita." destructive=${true} onConfirm=${remove} onCancel=${() => setDeleting(false)} />` : null}
  </section>`;
}
