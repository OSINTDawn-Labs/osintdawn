import React, { useEffect, useMemo, useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, ConfirmDialog, DataTable, EmptyState, Field, Modal, Select, Spinner, TextArea, TextInput, useAsync } from '../ui/components.js';
import { errorToast, toast } from '../state.js';
import { copyFor, formatDate } from '../utils/format.js';

function isoToLocalInput(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function localInputToIso(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function RefMulti({ collection, labelField, value, onChange }) {
  const [query, setQuery] = useState('');
  const { data, loading } = useAsync(() => api.get(`/api/data/${collection}?limit=500`), [collection]);
  const options = (data?.items ?? []).filter((item) => !query || String(item[labelField] ?? item.title ?? item.name ?? '').toLowerCase().includes(query.toLowerCase()));
  const selected = new Set(value ?? []);
  return html`<div className="ref-multi">
    <${TextInput} value=${query} onChange=${setQuery} placeholder="Filtrar…" />
    ${loading ? html`<${Spinner} />` : null}
    <div className="ref-list">
      ${options.length === 0 ? html`<span className="muted small">Nenhum registro disponível.</span>` : null}
      ${options.map(
        (item) => html`<label key=${item.id} className="checkbox small">
          <input
            type="checkbox"
            checked=${selected.has(item.id)}
            onChange=${(e) => {
              const next = new Set(selected);
              if (e.target.checked) next.add(item.id);
              else next.delete(item.id);
              onChange([...next]);
            }}
          />
          ${item[labelField] ?? item.title ?? item.name ?? item.id}
        </label>`,
      )}
    </div>
  </div>`;
}

function RefSingle({ collection, labelField, value, onChange }) {
  const { data, loading } = useAsync(() => api.get(`/api/data/${collection}?limit=500`), [collection]);
  if (loading) return html`<${Spinner} />`;
  return html`<${Select}
    value=${value ?? ''}
    onChange=${(v) => onChange(v || null)}
    placeholder="— nenhum —"
    options=${(data?.items ?? []).map((item) => ({ value: item.id, label: item[labelField] ?? item.title ?? item.name ?? item.id }))}
  />`;
}

function FieldInput({ field, value, onChange }) {
  if (field.type === 'textarea') {
    return html`<${TextArea} rows=${field.rows ?? 4} value=${value ?? ''} onChange=${onChange} />`;
  }
  if (field.type === 'select') {
    return html`<${Select} value=${value ?? ''} onChange=${onChange} placeholder=${field.placeholder ?? '—'} options=${field.options ?? []} />`;
  }
  if (field.type === 'number') {
    return html`<${TextInput} type="number" value=${value ?? ''} onChange=${onChange} />`;
  }
  if (field.type === 'datetime') {
    return html`<${TextInput} type="datetime-local" value=${isoToLocalInput(value)} onChange=${onChange} />`;
  }
  if (field.type === 'checkbox') {
    return html`<label className="checkbox"><input type="checkbox" checked=${!!value} onChange=${(e) => onChange(e.target.checked)} /> ${field.checkboxLabel ?? ''}</label>`;
  }
  if (field.type === 'list') {
    const text = Array.isArray(value) ? value.join(', ') : value ?? '';
    return html`<${TextInput} value=${text} onChange=${onChange} placeholder="separados por vírgula" />`;
  }
  if (field.type === 'json') {
    const text = value === undefined || value === null ? '' : typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    return html`<${TextArea} mono=${true} rows=${5} value=${text} onChange=${onChange} />`;
  }
  if (field.type === 'refMulti') {
    return html`<${RefMulti} collection=${field.collection} labelField=${field.labelField ?? 'title'} value=${value ?? []} onChange=${onChange} />`;
  }
  if (field.type === 'refSingle') {
    return html`<${RefSingle} collection=${field.collection} labelField=${field.labelField ?? 'title'} value=${value} onChange=${onChange} />`;
  }
  return html`<${TextInput} value=${value ?? ''} onChange=${onChange} placeholder=${field.placeholder ?? ''} />`;
}

function serializeField(field, raw) {
  if (field.type === 'list') {
    if (Array.isArray(raw)) return raw;
    return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  }
  if (field.type === 'json') {
    if (raw === '' || raw === null || raw === undefined) return {};
    if (typeof raw === 'object') return raw;
    return JSON.parse(raw);
  }
  if (field.type === 'select') return raw === '' || raw === null || raw === undefined ? undefined : raw;
  if (field.type === 'datetime') return localInputToIso(raw);
  if (field.type === 'number') return raw === '' || raw === null ? null : Number(raw);
  if (field.type === 'refSingle') return raw || null;
  return raw;
}

export function RecordForm({ config, record, onSaved, onClose }) {
  const initial = useMemo(() => {
    const values = {};
    for (const field of config.fields) {
      const base = record?.[field.key];
      values[field.key] =
        base !== undefined
          ? base
          : field.type === 'refMulti' || field.type === 'list'
            ? []
            : field.type === 'checkbox'
              ? false
              : field.type === 'select'
                ? (field.options?.[0]?.value ?? '')
                : '';
    }
    return values;
  }, [config, record]);
  const [values, setValues] = useState(initial);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => setValues(initial), [initial]);

  const save = async () => {
    setError(null);
    for (const field of config.fields) {
      if (field.required && (values[field.key] === '' || values[field.key] === undefined || values[field.key] === null)) {
        setError(`Campo obrigatório: ${field.label}`);
        return;
      }
    }
    let payload;
    try {
      payload = {};
      for (const field of config.fields) {
        const serialized = serializeField(field, values[field.key]);
        if (serialized !== undefined) payload[field.key] = serialized;
      }
    } catch {
      setError('Um dos campos JSON é inválido.');
      return;
    }
    setBusy(true);
    try {
      if (record) await api.patch(`/api/data/${config.collection}/${record.id}`, { patch: payload, expectedVersion: record.version });
      else await api.post(`/api/data/${config.collection}`, payload);
      toast(record ? 'Registro atualizado.' : 'Registro criado.');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const archive = async () => {
    try {
      await api.post(`/api/data/${config.collection}/${record.id}/archive`);
      toast('Registro arquivado.');
      onSaved();
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async () => {
    try {
      await api.del(`/api/data/${config.collection}/${record.id}`);
      toast('Registro excluído.');
      setConfirmDelete(false);
      onSaved();
    } catch (err) {
      setConfirmDelete(false);
      errorToast(err);
    }
  };

  return html`<${Modal}
    title=${record ? `Editar · ${record[config.labelField] ?? record.title ?? record.name ?? record.id}` : `Novo registro · ${config.title}`}
    onClose=${onClose}
    wide=${true}
    footer=${html`<div className="modal-actions">
      ${record
        ? html`<${Button} variant="ghost" onClick=${() => setConfirmDelete(true)}>Excluir<//>
            ${config.archivable !== false ? html`<${Button} variant="ghost" onClick=${archive}>Arquivar<//>` : null}`
        : null}
      <span className="spacer" />
      <${Button} onClick=${onClose}>Cancelar<//>
      <${Button} variant="primary" disabled=${busy} onClick=${save}>${busy ? 'Salvando…' : 'Salvar'}<//>
    </div>`}
  >
    <div className="form-grid two">
      ${config.fields.map(
        (field) => html`<div key=${field.key} className=${field.type === 'textarea' || field.type === 'json' || field.type === 'refMulti' ? 'span-2' : ''}>
          <${Field} label=${field.label} hint=${field.hint ?? null}>
            <${FieldInput} field=${field} value=${values[field.key]} onChange=${(v) => setValues((prev) => ({ ...prev, [field.key]: v }))} />
          <//>
        </div>`,
      )}
    </div>
    ${error ? html`<p className="form-error" role="alert">${error}</p>` : null}
    ${record ? html`<p className="muted small">ID ${record.id} · versão ${record.version} · atualizado em ${formatDate(record.updatedAt)}</p>` : null}
    ${confirmDelete
      ? html`<${ConfirmDialog}
          title="Excluir registro"
          message="A exclusão é definitiva e exige que nenhum outro registro dependa deste. Considere arquivar em vez de excluir."
          destructive=${true}
          confirmLabel="Excluir definitivamente"
          onConfirm=${remove}
          onCancel=${() => setConfirmDelete(false)}
        />`
      : null}
  <//>`;
}

export function CrudModule({ config }) {
  const [nonce, setNonce] = useState(0);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(null); // null | {record} | {record:null}
  const { data, loading, error } = useAsync(() => api.get(`/api/data/${config.collection}?limit=500&includeArchived=${config.showArchived ? 'true' : ''}`), [config.collection, nonce]);
  const rows = (data?.items ?? []).filter((row) => !query || JSON.stringify(row).toLowerCase().includes(query.toLowerCase()));
  const columns = config.columns.map((col) => ({
    key: col.key,
    label: col.label,
    render: col.render ?? ((row) => (col.key.endsWith('At') ? formatDate(row[col.key]) : copyFor(row[col.key]))),
  }));
  const reload = () => setNonce((n) => n + 1);

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>${config.title}</h2>
        ${config.subtitle ? html`<p className="muted">${config.subtitle}</p>` : null}
      </div>
      <${Button} variant="primary" onClick=${() => setEditing({ record: null })}>+ Novo<//>
    </header>
    <div className="toolbar">
      <${TextInput} value=${query} onChange=${setQuery} placeholder="Filtrar registros…" />
      <${Button} onClick=${reload}>Atualizar<//>
      <span className="muted small">${rows.length} registro(s)</span>
    </div>
    ${loading ? html`<${Spinner} />` : null}
    ${error ? html`<${EmptyState} title="Falha ao carregar" hint=${error.message} />` : null}
    ${!loading && !error
      ? html`<${DataTable} columns=${columns} rows=${rows} onRowClick=${(row) => setEditing({ record: row })} />`
      : null}
    ${editing
      ? html`<${RecordForm} config=${config} record=${editing.record} onClose=${() => setEditing(null)} onSaved=${() => { setEditing(null); reload(); }} />`
      : null}
  </section>`;
}
