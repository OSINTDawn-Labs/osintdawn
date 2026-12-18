import React, { useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, EmptyState, Field, Modal, Select, Spinner, TextArea, TextInput, useAsync } from '../ui/components.js';
import { errorToast, refreshStatus, setView, toast } from '../state.js';

const CLASSIFICATIONS = ['unclassified', 'public', 'internal', 'confidential', 'restricted'];

export function WorkspacesView() {
  const { data: workspaces, loading, reload } = useAsync(() => api.get('/api/workspaces'), []);
  const [creating, setCreating] = useState(false);
  const [opening, setOpening] = useState(null);
  const [recovery, setRecovery] = useState(null);

  const lock = async (workspace) => {
    try {
      await api.post(`/api/workspaces/${workspace.id}/lock`);
      await refreshStatus();
      toast('Workspace bloqueado.');
      reload();
    } catch (err) {
      errorToast(err);
    }
  };

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Workspaces</h2>
        <p className="muted">Cada workspace é um cofre independente, criptografado com a sua própria senha. Um workspace aberto por vez.</p>
      </div>
      <${Button} variant="primary" onClick=${() => setCreating(true)}>+ Novo workspace<//>
    </header>

    ${loading ? html`<${Spinner} />` : null}
    ${!loading && (workspaces ?? []).length === 0
      ? html`<${EmptyState}
          title="Nenhum workspace ainda"
          hint="Crie o primeiro workspace para começar. A senha mestra protege todos os dados em repouso; guarde-a com segurança e gere a chave de recuperação."
          action=${html`<${Button} variant="primary" onClick=${() => setCreating(true)}>Criar workspace<//>`}
        />`
      : null}

    <div className="workspace-grid">
      ${(workspaces ?? []).map(
        (workspace) => html`<article key=${workspace.id} className=${`workspace-card ${workspace.open ? 'open' : ''}`}>
          <header>
            <h3>${workspace.name}</h3>
            ${workspace.open ? html`<${Badge} tone="success">Aberto<//>` : workspace.archived ? html`<${Badge}>Arquivado<//>` : html`<${Badge} tone="neutral">Bloqueado<//>`}
          </header>
          <p className="muted small">${workspace.description || 'Sem descrição.'}</p>
          <dl className="workspace-meta">
            <div><dt>Classificação</dt><dd>${workspace.classification}</dd></div>
            <div><dt>Criado em</dt><dd>${new Date(workspace.createdAt).toLocaleDateString('pt-BR')}</dd></div>
            <div><dt>Último acesso</dt><dd>${workspace.lastOpenedAt ? new Date(workspace.lastOpenedAt).toLocaleString('pt-BR') : '—'}</dd></div>
          </dl>
          <footer>
            ${workspace.open
              ? html`<${Button} onClick=${() => lock(workspace)}>Bloquear<//>`
              : html`<${Button} variant="primary" onClick=${() => setOpening(workspace)}>Abrir<//>`}
          </footer>
        </article>`,
      )}
    </div>

    ${creating
      ? html`<${CreateWorkspaceModal}
          onClose=${() => setCreating(false)}
          onCreated=${(result) => {
            setCreating(false);
            reload();
            if (result.recoveryKey) setRecovery(result);
            else refreshStatus();
          }}
        />`
      : null}

    ${opening
      ? html`<${OpenWorkspaceModal}
          workspace=${opening}
          onClose=${() => setOpening(null)}
          onOpened=${async () => {
            setOpening(null);
            await refreshStatus();
            reload();
            toast(`Workspace “${opening.name}” desbloqueado.`);
            setView('dashboard');
          }}
        />`
      : null}

    ${recovery
      ? html`<${RecoveryKeyModal} recovery=${recovery} onClose=${async () => { setRecovery(null); await refreshStatus(); setView('dashboard'); }} />`
      : null}
  </section>`;
}

function CreateWorkspaceModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ name: '', description: '', password: '', confirm: '', classification: 'internal', retentionDays: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const submit = async () => {
    setError(null);
    if (!form.name.trim()) return setError('Informe um nome.');
    if (form.password.length < 8) return setError('A senha deve ter ao menos 8 caracteres.');
    if (form.password !== form.confirm) return setError('As senhas não conferem.');
    setBusy(true);
    try {
      const result = await api.post('/api/workspaces', {
        name: form.name.trim(),
        description: form.description,
        password: form.password,
        classification: form.classification,
        retentionDays: form.retentionDays ? Number(form.retentionDays) : null,
      });
      onCreated(result);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return html`<${Modal}
    title="Novo workspace"
    onClose=${onClose}
    footer=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} variant="primary" disabled=${busy} onClick=${submit}>${busy ? 'Criando…' : 'Criar workspace'}<//>`}
  >
    <div className="form-grid">
      <${Field} label="Nome"><${TextInput} value=${form.name} onChange=${set('name')} placeholder="Ex.: Due diligence — Projeto Aurora" /><//>
      <${Field} label="Descrição"><${TextArea} rows=${2} value=${form.description} onChange=${set('description')} /><//>
      <${Field} label="Classificação"><${Select} value=${form.classification} onChange=${set('classification')} options=${CLASSIFICATIONS.map((c) => ({ value: c, label: c }))} /><//>
      <${Field} label="Retenção padrão (dias)" hint="Opcional. Gera uma política de revisão, nunca exclusão automática."><${TextInput} type="number" value=${form.retentionDays} onChange=${set('retentionDays')} /><//>
      <${Field} label="Senha mestra" hint="Mínimo de 8 caracteres. Sem ela (ou sem a chave de recuperação) os dados não podem ser lidos."><${TextInput} type="password" value=${form.password} onChange=${set('password')} /><//>
      <${Field} label="Confirmar senha"><${TextInput} type="password" value=${form.confirm} onChange=${set('confirm')} /><//>
      ${error ? html`<p className="form-error" role="alert">${error}</p>` : null}
    </div>
  <//>`;
}

function OpenWorkspaceModal({ workspace, onClose, onOpened }) {
  const [mode, setMode] = useState('password');
  const [password, setPassword] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/api/workspaces/${workspace.id}/open`, mode === 'password' ? { password } : { recoveryKey });
      await onOpened();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return html`<${Modal}
    title=${`Abrir “${workspace.name}”`}
    onClose=${onClose}
    footer=${html`<${Button} onClick=${onClose}>Cancelar<//><${Button} variant="primary" disabled=${busy} onClick=${submit}>${busy ? 'Desbloqueando…' : 'Desbloquear'}<//>`}
  >
    <div className="tabs-inline">
      <button className=${`tab ${mode === 'password' ? 'active' : ''}`} onClick=${() => setMode('password')}>Senha</button>
      <button className=${`tab ${mode === 'recovery' ? 'active' : ''}`} onClick=${() => setMode('recovery')}>Chave de recuperação</button>
    </div>
    <div className="form-grid" style=${{ marginTop: '1rem' }}>
      ${mode === 'password'
        ? html`<${Field} label="Senha do workspace"><${TextInput} type="password" value=${password} onChange=${setPassword} /><//>`
        : html`<${Field} label="Chave de recuperação" hint="Formato XXXX-XXXX-…"><${TextInput} value=${recoveryKey} onChange=${setRecoveryKey} /><//>`}
      ${error ? html`<p className="form-error" role="alert">${error}</p>` : null}
    </div>
  <//>`;
}

function RecoveryKeyModal({ recovery, onClose }) {
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(recovery.recoveryKey);
    setCopied(true);
  };
  return html`<${Modal}
    title="Guarde a chave de recuperação"
    onClose=${onClose}
    footer=${html`<${Button} variant="primary" disabled=${!confirmed} onClick=${onClose}>Já guardei a chave<//>`}
  >
    <p className="warning-box"><strong>Esta chave é exibida uma única vez.</strong> Sem ela, e sem a senha, os dados do workspace são irrecuperáveis. Anote-a em local seguro.</p>
    <pre className="recovery-key">${recovery.recoveryKey}</pre>
    <div className="row gap">
      <${Button} onClick=${copy}>${copied ? 'Copiado' : 'Copiar chave'}<//>
    </div>
    <label className="checkbox" style=${{ marginTop: '1rem' }}>
      <input type="checkbox" checked=${confirmed} onChange=${(e) => setConfirmed(e.target.checked)} />
      Confirmo que guardei a chave em local seguro.
    </label>
  <//>`;
}
