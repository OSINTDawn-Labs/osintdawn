import React, { useRef, useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, Field, MarkdownView, Spinner, TextArea, useAsync, useDebounced } from '../ui/components.js';
import { errorToast } from '../state.js';
import { formatBytes } from '../utils/format.js';

export function ToolsView() {
  const fileRef = useRef(null);
  const [hashResult, setHashResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [markdownText, setMarkdownText] = useState('# Título\n\nTexto com **negrito** e [[wikilink]].\n\n- item');
  const debounced = useDebounced(markdownText, 300);
  const { data: rendered } = useAsync(() => api.post('/api/markdown', { text: debounced }), [debounced]);

  const inspect = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      setHashResult(await api.upload('/api/tools/hash', file));
    } catch (err) {
      errorToast(err);
    } finally {
      setBusy(false);
    }
  };

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Ferramentas locais</h2>
        <p className="muted">Hash, identificação de tipo e prévia de Markdown processados localmente. Nada é enviado para fora.</p>
      </div>
    </header>

    <div className="two-col">
      <div className="panel">
        <h3>SHA-256 e identificação de arquivo</h3>
        <input ref=${fileRef} type="file" className="input-file" onChange=${(e) => inspect(e.target.files?.[0])} />
        ${busy ? html`<${Spinner} />` : null}
        ${hashResult
          ? html`<dl className="detail-grid one" style=${{ marginTop: '1rem' }}>
              <div><dt>SHA-256</dt><dd className="mono-break">${hashResult.sha256}</dd></div>
              <div><dt>Tamanho</dt><dd>${formatBytes(hashResult.size)}</dd></div>
              <div><dt>Tipo detectado</dt><dd>${hashResult.inspection.mime}</dd></div>
              <div><dt>Parser permitido</dt><dd>${hashResult.inspection.parseAllowed ? 'sim' : 'não'}</dd></div>
              ${hashResult.inspection.warnings.map((warning, i) => html`<div key=${i}><dt>Aviso</dt><dd>${warning}</dd></div>`)}
            </dl>`
          : html`<p className="muted small">Selecione um arquivo para calcular o hash e inspecionar o tipo real.</p>`}
      </div>

      <div className="panel">
        <h3>Prévia segura de Markdown</h3>
        <div className="form-grid">
          <${Field} label="Markdown"><${TextArea} rows=${7} value=${markdownText} onChange=${setMarkdownText} mono=${true} /><//>
        </div>
        <div className="markdown-preview"><${MarkdownView} renderedHtml=${rendered?.html ?? ''} /></div>
        <p className="muted small">HTML bruto é escapado; links externos não se tornam clicáveis.</p>
      </div>
    </div>

    <div className="panel">
      <h3>Limites honestos destas ferramentas</h3>
      <ul className="simple-list">
        <li>Não há OCR, extração de PDF ou leitura de metadados EXIF nesta versão: tais parsers exigem dependências MIT aprovadas e testadas.</li>
        <li>ZIP/XLSX são lidos com limites de expansão; conteúdo ativo (macros, scripts) nunca é executado.</li>
        <li>Hash comprova correspondência de bytes; não atesta autoria nem veracidade.</li>
      </ul>
    </div>
  </section>`;
}
