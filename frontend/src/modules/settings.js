import React, { useState } from 'react';
import { html } from '../ui/html.js';
import { api } from '../api.js';
import { Badge, Button, Field, Select, Spinner, TextInput, useAsync } from '../ui/components.js';
import { errorToast, store, toast, useApp } from '../state.js';
import { catalogs, setLocale, t } from '../i18n.js';

export function SettingsView() {
  const app = useApp();
  const [passwords, setPasswords] = useState({ oldPassword: '', newPassword: '', confirm: '' });
  const [passwordError, setPasswordError] = useState(null);
  const [passwordResult, setPasswordResult] = useState(null);
  const [diagnostics, setDiagnostics] = useState(null);
  const [running, setRunning] = useState(false);

  const changePassword = async () => {
    setPasswordError(null);
    setPasswordResult(null);
    if (passwords.newPassword.length < 8) return setPasswordError('A nova senha deve ter ao menos 8 caracteres.');
    if (passwords.newPassword !== passwords.confirm) return setPasswordError('As senhas não conferem.');
    try {
      const result = await api.post(`/api/workspaces/${app.status.workspace.id}/change-password`, {
        oldPassword: passwords.oldPassword,
        newPassword: passwords.newPassword,
      });
      setPasswordResult(result);
      setPasswords({ oldPassword: '', newPassword: '', confirm: '' });
      toast('Senha alterada. A chave de recuperação anterior foi invalidada.');
    } catch (err) {
      setPasswordError(err.message);
    }
  };

  const runDiagnostics = async () => {
    setRunning(true);
    try {
      setDiagnostics(await api.get('/api/diagnostics'));
    } catch (err) {
      errorToast(err);
    } finally {
      setRunning(false);
    }
  };

  return html`<section className="page">
    <header className="page-head">
      <div>
        <h2>Configurações e diagnóstico</h2>
        <p className="muted">Preferências locais, rotação de senha e verificação de saúde do workspace.</p>
      </div>
    </header>

    <div className="two-col">
      <div className="panel">
        <h3>Aparência</h3>
        <div className="form-grid">
          <${Field} label="Tema">
            <${Select} value=${app.theme} onChange=${(v) => store.set({ theme: v })} options=${[{ value: 'dark', label: t('theme.dark') }, { value: 'light', label: t('theme.light') }]} />
          <//>
          <${Field} label="Idioma" hint="A interface está em pt-BR; a arquitetura de tradução aceita novos catálogos.">
            <${Select} value=${document.documentElement.lang || 'pt-BR'} onChange=${(v) => { setLocale(v); document.documentElement.lang = v; toast('Idioma alterado (parcial para en).'); }} options=${Object.keys(catalogs).map((l) => ({ value: l, label: l }))} />
          <//>
        </div>
      </div>

      <div className="panel">
        <h3>Alterar senha mestra</h3>
        <div className="form-grid">
          <${Field} label="Senha atual"><${TextInput} type="password" value=${passwords.oldPassword} onChange=${(v) => setPasswords((p) => ({ ...p, oldPassword: v }))} /><//>
          <${Field} label="Nova senha"><${TextInput} type="password" value=${passwords.newPassword} onChange=${(v) => setPasswords((p) => ({ ...p, newPassword: v }))} /><//>
          <${Field} label="Confirmar nova senha"><${TextInput} type="password" value=${passwords.confirm} onChange=${(v) => setPasswords((p) => ({ ...p, confirm: v }))} /><//>
        </div>
        <p className="warning-box">Ao trocar a senha, a chave de recuperação anterior deixa de funcionar. Gere e guarde uma nova imediatamente.</p>
        ${passwordError ? html`<p className="form-error">${passwordError}</p>` : null}
        ${passwordResult ? html`<p className="success-box">Senha alterada com sucesso.</p>` : null}
        <${Button} variant="primary" onClick=${changePassword}>Alterar senha<//>
      </div>
    </div>

    <div className="panel">
      <div className="row spread">
        <h3>Diagnóstico local</h3>
        <${Button} onClick=${runDiagnostics} disabled=${running}>${running ? 'Verificando…' : 'Executar diagnóstico'}<//>
      </div>
      ${running ? html`<${Spinner} />` : null}
      ${diagnostics
        ? html`<div className="diag-grid">
            <div><span className="diag-label">Auditoria</span><${Badge} tone=${diagnostics.audit.ok ? 'success' : 'danger'}>${diagnostics.audit.ok ? 'íntegra' : 'quebrada'}<//></div>
            <div><span className="diag-label">Custódia</span><${Badge} tone=${diagnostics.custody.ok ? 'success' : 'danger'}>${diagnostics.custody.ok ? `${diagnostics.custody.checked} evidência(s) ok` : 'falha'}<//></div>
            <div><span className="diag-label">Criptografia</span><${Badge} tone=${diagnostics.encryption.atRest ? 'success' : 'danger'}>${diagnostics.encryption.algorithm ?? 'desligada'}<//></div>
            <div><span className="diag-label">Objetos no cofre</span><span>${diagnostics.vault?.objects ?? 0}</span></div>
            <div><span className="diag-label">Objetos ausentes</span><span>${diagnostics.vault?.missing ?? 0}</span></div>
            <div><span className="diag-label">Versões</span><span>OSINTDawn ${diagnostics.appVersion} · Node ${diagnostics.node}</span></div>
            <div><span className="diag-label">Plataforma</span><span>${diagnostics.platform}/${diagnostics.arch}</span></div>
            <div><span className="diag-label">Disco livre</span><span>${diagnostics.disk ? `${(diagnostics.disk.freeBytes / 1024 ** 3).toFixed(1)} GB` : 'n/d'}</span></div>
          </div>
          <details>
            <summary>Ver relatório completo (sem conteúdo de documentos)</summary>
            <pre className="json-view">{JSON.stringify(diagnostics, null, 2)}</pre>
          </details>`
        : null}
    </div>

    <div className="panel brand-about">
      <div className="brand-about-head">
        <div className="brand-about-mark" aria-hidden="true">O</div>
        <div>
          <div className="brand-about-wordmark">OSINT<span>Dawn</span></div>
          <div className="muted">Local Intelligence &amp; Knowledge Workstation</div>
        </div>
      </div>
      <div className="palette" aria-label="Paleta oficial">
        ${[['#245BFF','Azul elétrico'],['#00E5FF','Ciano'],['#00D6C9','Turquesa'],['#00F5B8','Verde aurora'],['#925CFF','Violeta'],['#FFC247','Dourado aurora']].map(
          ([color, name]) => html`<span className="swatch" key=${color}><i style=${{ background: color }}></i>${name}</span>`,
        )}
      </div>
    </div>
    <div className="panel">
      <h3>Sobre</h3>
      <p>OSINTDawn v${app.status?.appVersion} · Local Intelligence & Knowledge Workstation.</p>
      <p className="muted">Aplicação local-first, projetada para operar 100% offline. Código original sob licença MIT. Sem telemetria, sem sincronização, sem APIs externas em tempo de execução.</p>
      <p className="muted small">Documentação em <code>docs/</code> · política de segurança em <code>SECURITY.md</code>.</p>
    </div>
  </section>`;
}
