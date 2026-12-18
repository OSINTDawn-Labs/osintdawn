import React, { useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, Field, Spinner, TextInput, useAsync } from '../ui/components.js';
import { errorToast, refreshStatus, toast } from '../state.js';
import { formatBytes, formatDate } from '../utils/format.js';

export function BackupView() {
  const [nonce, setNonce] = useState(0);
  const { data, loading } = useAsync(() => api.get('/api/backups'), [nonce]);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState(null);
  const [verifyPassword, setVerifyPassword] = useState('');
  const [verification, setVerification] = useState(null);
  const [restoreName, setRestoreName] = useState('');
  const [restoreResult, setRestoreResult] = useState(null);

  const createBackup = async () => {
    if (password.length < 8) return errorToast(new Error('A senha do backup deve ter ao menos 8 caracteres.'));
    setBusy(true);
    try {
      const record = await api.post('/api/backups', { password, kind: 'manual' });
      setPassword('');
      setNonce((n) => n + 1);
      toast(`Backup criado e verificado: ${record.files} arquivos.`);
    } catch (err) {
      errorToast(err);
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!selected) return;
    try {
      const result = await api.post('/api/backups/verify', { path: selected.path, password: verifyPassword });
      setVerification(result);
    } catch (err) {
      setVerification({ ok: false, error: err.message });
    }
  };

  const restore = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const result = await api.post('/api/backups/restore', {
        path: selected.path,
        password: verifyPassword,
        ...(restoreName.trim() ? { name: restoreName.trim() } : {}),
      });
      setRestoreResult(result);
      await refreshStatus();
      setNonce((n) => n + 1);
      toast('Backup restaurado como novo workspace.');
    } catch (err) {
      errorToast(err);
    } finally {
      setBusy(false);
    }
  };

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Backup e restauração</h2>
        <p className="muted">Pacote cifrado com senha própria de backup, manifesto por arquivo e verificação automática. A senha do workspace continua necessária para abrir o restaurado.</p>
      </div>
    </header>

    <div className="panel">
      <h3>Criar backup do workspace aberto</h3>
      <div className="row gap">
        <div className="grow"><${Field} label="Senha do backup (mínimo 8 caracteres)"><${TextInput} type="password" value=${password} onChange=${setPassword} /><//></div>
        <${Button} variant="primary" disabled=${busy} onClick=${createBackup}>${busy ? 'Criando…' : 'Criar e verificar'}<//>
      </div>
    </div>

    ${loading ? html`<${Spinner} />` : null}
    <div className="panel">
      <h3>Backups registrados</h3>
      <ul className="record-list">
        ${(data?.items ?? []).map(
          (record) => html`<li key={record.id} className=${selected?.id === record.id ? 'active' : ''}>
            <button onClick=${() => { setSelected(record); setVerification(null); setRestoreResult(null); }}>
              <span className="record-primary mono small">{record.path}</span>
              <span className="record-meta">
                <${Badge} tone=${record.verified ? 'success' : 'warning'}>${record.verified ? 'verificado' : 'não verificado'}<//>
                <span className="muted small">${formatDate(record.createdAt)} · ${formatBytes(record.size)}</span>
              </span>
            </button>
          </li>`,
        )}
        ${(data?.items ?? []).length === 0 ? html`<li className="muted">Nenhum backup registrado.</li>` : null}
      </ul>
    </div>

    ${selected
      ? html`<div className="panel">
          <h3>Verificar / restaurar selecionado</h3>
          <p className="mono small muted">{selected.path}</p>
          <div className="row gap">
            <div className="grow"><${Field} label="Senha do backup"><${TextInput} type="password" value=${verifyPassword} onChange=${setVerifyPassword} /><//></div>
            <${Button} onClick=${verify}>Verificar pacote<//>
          </div>
          ${verification
            ? verification.ok
              ? html`<p className="success-box">Pacote íntegro · ${verification.files.length} arquivo(s) · workspace “${verification.workspaceName}”</p>`
              : html`<p className="warning-box">Falha: ${verification.error}</p>`
            : null}
          <div className="row gap" style=${{ marginTop: '1rem' }}>
            <div className="grow"><${Field} label="Nome do workspace restaurado (opcional)"><${TextInput} value=${restoreName} onChange=${setRestoreName} /><//></div>
            <${Button} variant="primary" disabled=${busy || !verification?.ok} onClick=${restore}>Restaurar como novo workspace<//>
          </div>
          ${restoreResult
            ? html`<p className="success-box">Restaurado: “${restoreResult.workspace.name}” em ${restoreResult.directory}. Abra-o com a senha original do workspace.</p>`
            : null}
        </div>`
      : null}
  </section>`;
}
