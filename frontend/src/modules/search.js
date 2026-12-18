import React, { useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, EmptyState, Field, Modal, Spinner, TextInput, useDebounced } from '../ui/components.js';
import { errorToast } from '../state.js';

export function SearchView() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(null);
  const debounced = useDebounced(query, 300);

  React.useEffect(() => {
    let alive = true;
    if (!debounced.trim()) {
      setResults(null);
      return undefined;
    }
    setBusy(true);
    api
      .get(`/api/search?q=${encodeURIComponent(debounced)}&limit=100`)
      .then((data) => alive && setResults(data))
      .catch((err) => alive && errorToast(err))
      .finally(() => alive && setBusy(false));
    return () => {
      alive = false;
    };
  }, [debounced]);

  const openDetail = async (result) => {
    try {
      setDetail(await api.get(`/api/data/${result.collection}/${result.id}`));
    } catch (err) {
      errorToast(err);
    }
  };

  const grouped = results?.results.reduce((acc, result) => {
    (acc[result.collection] ??= []).push(result);
    return acc;
  }, {});

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Pesquisa</h2>
        <p className="muted">Pesquisa transversal local. Operadores: <code>type:</code> <code>status:</code> <code>case:</code> <code>entity:</code> <code>source:</code> <code>tag:</code> <code>hash:</code> <code>date:</code>, além de frases "entre aspas", OR, NOT e prefixo*.</p>
      </div>
    </header>
    <div className="toolbar">
      <${TextInput} value=${query} onChange=${setQuery} placeholder="Ex.: type:cases aurora OR \"cadeia de custódia\"" />
    </div>
    ${busy ? html`<${Spinner} />` : null}
    ${results
      ? html`<p className="muted small">${results.total} resultado(s) em ${results.took} ms</p>`
      : html`<${EmptyState} title="Digite um termo" hint="A busca cobre casos, fontes, evidências, entidades, notas, afirmações, hipóteses, eventos, tarefas e relatórios." />`}
    ${grouped
      ? Object.entries(grouped).map(
          ([collection, items]) => html`<div key=${collection} className="search-group">
            <h3>${collection} <span className="muted small">${items.length}</span></h3>
            <ul className="search-results">
              ${items.map(
                (item) => html`<li key=${item.id}>
                  <button onClick=${() => openDetail(item)}>
                    <span className="record-primary">${item.title}</span>
                    <span className="search-snippet">${item.snippet}</span>
                  </button>
                </li>`,
              )}
            </ul>
          </div>`,
        )
      : null}
    ${detail
      ? html`<${Modal}
          title=${`${detail.title ?? detail.name ?? detail.text ?? detail.id}`}
          onClose=${() => setDetail(null)}
          wide=${true}
        >
          <dl className="detail-grid">
            ${['id', 'version', 'status', 'createdAt', 'updatedAt', 'storedSha256', 'mime', 'size', 'classification']
              .filter((key) => detail[key] !== undefined && detail[key] !== null)
              .map((key) => html`<div key=${key}><dt>${key}</dt><dd className="mono-break">${String(detail[key])}</dd></div>`)}
          </dl>
          <details><summary>Documento completo</summary><pre className="json-view">${JSON.stringify(detail, null, 2)}</pre></details>
        <//>`
      : null}
  </section>`;
}
