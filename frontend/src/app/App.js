import React, { useEffect } from 'react';
import { html } from '../ui/html.js';
import { useApp, refreshStatus, store } from '../state.js';
import { Sidebar, TopBar, StatusBar, CommandPalette } from '../shell/chrome.js';
import { Toasts } from '../ui/components.js';
import { DashboardView } from '../modules/dashboard.js';
import { WorkspacesView } from '../modules/workspaces.js';
import { CrudModule } from '../modules/generic.js';
import { CASES_CONFIG, ENTITIES_CONFIG, SOURCES_CONFIG } from '../modules/configs.js';
import { EvidenceView } from '../modules/evidence.js';
import { KnowledgeView } from '../modules/knowledge.js';
import { LinkAnalysisView } from '../modules/graph.js';
import { TimelineView } from '../modules/timeline.js';
import { AnalysisView } from '../modules/analysis.js';
import { DataLabView } from '../modules/datalab.js';
import { ReportsView } from '../modules/reports.js';
import { AuditView } from '../modules/audit.js';
import { GovernanceView } from '../modules/governance.js';
import { BackupView } from '../modules/backup.js';
import { SettingsView } from '../modules/settings.js';
import { MindMapsView, WhiteboardView } from '../modules/canvas.js';
import { TasksView } from '../modules/tasks.js';
import { SearchView } from '../modules/search.js';
import { ToolsView } from '../modules/tools.js';

const CasesView = () => html`<${CrudModule} config=${CASES_CONFIG} />`;
const SourcesView = () => html`<${CrudModule} config=${SOURCES_CONFIG} />`;
const EntitiesView = () => html`<${CrudModule} config=${ENTITIES_CONFIG} />`;

const VIEWS = {
  dashboard: DashboardView,
  workspaces: WorkspacesView,
  cases: CasesView,
  sources: SourcesView,
  evidence: EvidenceView,
  entities: EntitiesView,
  linkAnalysis: LinkAnalysisView,
  knowledge: KnowledgeView,
  mindmaps: MindMapsView,
  whiteboard: WhiteboardView,
  timeline: TimelineView,
  analysis: AnalysisView,
  datalab: DataLabView,
  tools: ToolsView,
  search: SearchView,
  tasks: TasksView,
  reports: ReportsView,
  audit: AuditView,
  governance: GovernanceView,
  backup: BackupView,
  settings: SettingsView,
};

export function App() {
  const app = useApp();

  useEffect(() => {
    document.documentElement.dataset.theme = app.theme;
    localStorage.setItem('dawn.theme', app.theme);
  }, [app.theme]);

  useEffect(() => {
    refreshStatus();
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        store.set({ commandOpen: !store.get().commandOpen });
      }
      if (event.key === 'Escape') store.set({ commandOpen: false });
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  if (!app.status) {
    return html`<div className="boot-screen">
      <div className="boot-brand">OSINT<span>Dawn</span></div>
      <div className="boot-sub">Local Intelligence & Knowledge Workstation</div>
      <div className="boot-bar"><span /></div>
    </div>`;
  }

  const locked = !app.status.workspace;
  const effectiveView = locked && app.view !== 'workspaces' ? 'workspaces' : app.view;
  const View = VIEWS[effectiveView] ?? WorkspacesView;
  const shellApp = effectiveView === app.view ? app : { ...app, view: effectiveView };

  return html`<div className="app-shell">
    <${Sidebar} app=${shellApp} locked=${locked} />
    <div className="app-main">
      <${TopBar} app=${shellApp} />
      <div className="app-content" key=${effectiveView}><${View} app=${app} /></div>
      <${StatusBar} app=${app} />
    </div>
    <${CommandPalette} app=${app} />
    <${Toasts} toasts=${app.toasts} />
  </div>`;
}
