/**
 * Centralized message catalog. pt-BR is the source of truth; en is the next
 * locale to be completed (missing keys fall back to pt-BR by design).
 */
export const catalogs = {
  'pt-BR': {
    'app.tagline': 'Local Intelligence & Knowledge Workstation',
    'app.offline': 'Offline',
    'app.localOnly': '100% local',
    'nav.dashboard': 'Dashboard',
    'nav.workspaces': 'Workspaces',
    'nav.cases': 'Casos',
    'nav.sources': 'Fontes',
    'nav.evidence': 'Cofre de evidências',
    'nav.entities': 'Entidades',
    'nav.linkAnalysis': 'Link Analysis',
    'nav.knowledge': 'Base de conhecimento',
    'nav.mindmaps': 'Mapas mentais',
    'nav.whiteboard': 'Whiteboard',
    'nav.timeline': 'Linha do tempo',
    'nav.analysis': 'Análise de inteligência',
    'nav.datalab': 'Data Lab',
    'nav.tools': 'Ferramentas locais',
    'nav.search': 'Pesquisa',
    'nav.tasks': 'Tarefas',
    'nav.reports': 'Reports Studio',
    'nav.audit': 'Auditoria e integridade',
    'nav.governance': 'Governança e retenção',
    'nav.backup': 'Backup e restauração',
    'nav.settings': 'Configurações e diagnóstico',
    'group.work': 'Trabalho',
    'group.knowledge': 'Conhecimento',
    'group.analysis': 'Análise',
    'group.trust': 'Confiança',
    'group.system': 'Sistema',
    'action.save': 'Salvar',
    'action.cancel': 'Cancelar',
    'action.create': 'Criar',
    'action.edit': 'Editar',
    'action.delete': 'Excluir',
    'action.archive': 'Arquivar',
    'action.close': 'Fechar',
    'action.open': 'Abrir',
    'action.lock': 'Bloquear',
    'action.unlock': 'Desbloquear',
    'action.verify': 'Verificar',
    'action.export': 'Exportar',
    'action.import': 'Importar',
    'action.refresh': 'Atualizar',
    'action.search': 'Pesquisar',
    'action.copy': 'Copiar',
    'action.confirm': 'Confirmar',
    'action.back': 'Voltar',
    'state.loading': 'Carregando…',
    'state.empty': 'Nenhum registro.',
    'state.error': 'Ocorreu um erro.',
    'state.locked': 'Workspace bloqueado',
    'state.saved': 'Salvo',
    'command.placeholder': 'Digite um comando ou módulo…',
    'command.theme': 'Alternar tema',
    'command.lock': 'Bloquear workspace',
    'theme.dark': 'Escuro',
    'theme.light': 'Claro',
    'footer.integrity': 'Integridade',
    'footer.backup': 'Backup',
  },
  en: {
    'app.tagline': 'Local Intelligence & Knowledge Workstation',
    'app.offline': 'Offline',
    'nav.dashboard': 'Dashboard',
    'nav.workspaces': 'Workspaces',
    'nav.cases': 'Cases',
  },
};

let currentLocale = 'pt-BR';

export function setLocale(locale) {
  currentLocale = catalogs[locale] ? locale : 'pt-BR';
  return currentLocale;
}

export function getLocale() {
  return currentLocale;
}

export function t(key, vars = {}) {
  const value = catalogs[currentLocale]?.[key] ?? catalogs['pt-BR'][key] ?? key;
  return String(value).replace(/\{(\w+)\}/g, (_, name) => (vars[name] !== undefined ? String(vars[name]) : `{${name}}`));
}
