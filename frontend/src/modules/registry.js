export const NAV_GROUPS = [
  {
    id: 'work',
    labelKey: 'group.work',
    items: [
      { id: 'dashboard', labelKey: 'nav.dashboard', icon: 'dashboard' },
      { id: 'workspaces', labelKey: 'nav.workspaces', icon: 'workspace' },
      { id: 'cases', labelKey: 'nav.cases', icon: 'case' },
      { id: 'sources', labelKey: 'nav.sources', icon: 'source' },
      { id: 'evidence', labelKey: 'nav.evidence', icon: 'evidence' },
      { id: 'entities', labelKey: 'nav.entities', icon: 'entity' },
      { id: 'linkAnalysis', labelKey: 'nav.linkAnalysis', icon: 'graph' },
    ],
  },
  {
    id: 'knowledge',
    labelKey: 'group.knowledge',
    items: [
      { id: 'knowledge', labelKey: 'nav.knowledge', icon: 'knowledge' },
      { id: 'mindmaps', labelKey: 'nav.mindmaps', icon: 'mindmap' },
      { id: 'whiteboard', labelKey: 'nav.whiteboard', icon: 'whiteboard' },
    ],
  },
  {
    id: 'analysis',
    labelKey: 'group.analysis',
    items: [
      { id: 'timeline', labelKey: 'nav.timeline', icon: 'timeline' },
      { id: 'analysis', labelKey: 'nav.analysis', icon: 'analysis' },
      { id: 'datalab', labelKey: 'nav.datalab', icon: 'datalab' },
      { id: 'tools', labelKey: 'nav.tools', icon: 'tools' },
      { id: 'search', labelKey: 'nav.search', icon: 'search' },
      { id: 'tasks', labelKey: 'nav.tasks', icon: 'tasks' },
      { id: 'reports', labelKey: 'nav.reports', icon: 'reports' },
    ],
  },
  {
    id: 'trust',
    labelKey: 'group.trust',
    items: [
      { id: 'audit', labelKey: 'nav.audit', icon: 'audit' },
      { id: 'governance', labelKey: 'nav.governance', icon: 'governance' },
      { id: 'backup', labelKey: 'nav.backup', icon: 'backup' },
    ],
  },
  {
    id: 'system',
    labelKey: 'group.system',
    items: [{ id: 'settings', labelKey: 'nav.settings', icon: 'settings' }],
  },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((group) => group.items);
