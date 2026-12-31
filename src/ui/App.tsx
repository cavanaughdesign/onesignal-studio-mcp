import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  FileCode2,
  GitBranch,
  LayoutDashboard,
  ListChecks,
  MessageSquare,
  Moon,
  Send,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import { FullscreenControl } from './components/FullscreenControl';
import { useStudioBridge } from './lib/bridge';
import type {
  CampaignTask,
  DurableJob,
  PublicAppProfile,
  SavedDraft,
  StudioBootstrapPayload,
  StudioTab,
} from './lib/types';
import { AnalyticsExportsView } from './views/AnalyticsExportsView';
import { AudienceView } from './views/AudienceView';
import { ComposerView } from './views/ComposerView';
import { JourneysView } from './views/JourneysView';
import { MessagesView } from './views/MessagesView';
import { OrgVaultView } from './views/OrgVaultView';
import { OverviewView } from './views/OverviewView';
import { TasksView } from './views/TasksView';
import { TemplatesInAppView } from './views/TemplatesInAppView';

const TABS: Array<{ id: StudioTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'composer', label: 'Composer', icon: Send },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'audience', label: 'Audience', icon: Users },
  { id: 'templates', label: 'Templates & IAM', icon: FileCode2 },
  { id: 'journeys', label: 'Journeys', icon: GitBranch },
  { id: 'analytics', label: 'Deliverability', icon: BarChart3 },
  { id: 'tasks', label: 'Tasks', icon: ListChecks },
  { id: 'vault', label: 'Org & Vault', icon: ShieldCheck },
];

export default function App() {
  const bridge = useStudioBridge();
  const [activeTab, setActiveTab] = useState<StudioTab>('overview');
  const [apps, setApps] = useState<PublicAppProfile[]>([]);
  const [currentAppKey, setCurrentAppKey] = useState<string | null>(null);
  const [orgKeyConfigured, setOrgKeyConfigured] = useState(false);
  const [maskedOrgKey, setMaskedOrgKey] = useState('');
  const [jobs, setJobs] = useState<DurableJob[]>([]);
  const [drafts, setDrafts] = useState<SavedDraft[]>([]);
  const [campaignTasks, setCampaignTasks] = useState<CampaignTask[]>([]);

  useEffect(() => {
    setActiveTab(bridge.initialTab);
  }, [bridge.initialTab]);

  const refreshBootstrap = useCallback(async () => {
    try {
      const data = await bridge.callTool<StudioBootstrapPayload>('app_bootstrap_studio');
      setApps(data.apps ?? []);
      setCurrentAppKey(data.currentAppKey ?? null);
      setOrgKeyConfigured(Boolean(data.orgKeyConfigured));
      setMaskedOrgKey(data.maskedOrgKey ?? '');
      setJobs(data.jobs ?? []);
      setDrafts(data.drafts ?? []);
      setCampaignTasks(data.campaignTasks ?? []);
    } catch {
      // Keep UI interactive even before first app is configured
    }
  }, [bridge]);

  useEffect(() => {
    if (bridge.ready) {
      void refreshBootstrap();
    }
  }, [bridge.ready, refreshBootstrap]);

  const handleSwitchApp = async (nextKey: string) => {
    try {
      await bridge.callTool('switch_app', { appKey: nextKey });
      await refreshBootstrap();
    } catch {
      // ignore
    }
  };

  const currentApp = apps.find((a) => a.key === currentAppKey) ?? apps[0] ?? null;

  return (
    <div className={`os-shell ${bridge.isFullscreen ? 'fullscreen' : ''}`}>
      <header className="os-topbar">
        <div className="os-brand">
          <div className="os-brand-dot" aria-hidden="true">OS</div>
          <div>
            <div className="os-brand-title">OneSignal Studio</div>
          </div>
          <span className="os-badge">
            <Activity size={11} /> {bridge.mode === 'mcp-app' ? 'MCP App' : 'Standalone'}
          </span>
        </div>

        <div className="os-topbar-actions">
          {apps.length > 0 && (
            <select
              aria-label="Active OneSignal App"
              className="os-select"
              style={{ width: 'auto', minWidth: 150 }}
              value={currentApp?.key ?? ''}
              onChange={(e) => void handleSwitchApp(e.target.value)}
            >
              {apps.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.name} ({a.key})
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            className="os-btn os-btn-ghost"
            onClick={() => bridge.setTheme(bridge.theme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle color theme"
            title="Toggle color theme"
          >
            {bridge.theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          <FullscreenControl bridge={bridge} activeTab={activeTab} activeAppKey={currentApp?.key} />
        </div>
      </header>

      <nav className="os-nav" aria-label="Studio Sections">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              className={`os-tab ${activeTab === t.id ? 'active' : ''}`}
              onClick={() => setActiveTab(t.id)}
            >
              <Icon size={14} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </nav>

      <main className="os-main">
        {activeTab === 'overview' && (
          <OverviewView bridge={bridge} currentApp={currentApp} jobs={jobs} onNavigate={setActiveTab} />
        )}
        {activeTab === 'composer' && (
          <ComposerView
            bridge={bridge}
            currentApp={currentApp}
            drafts={drafts}
            onRefreshBootstrap={refreshBootstrap}
          />
        )}
        {activeTab === 'messages' && <MessagesView bridge={bridge} currentApp={currentApp} />}
        {activeTab === 'audience' && <AudienceView bridge={bridge} currentApp={currentApp} />}
        {activeTab === 'templates' && <TemplatesInAppView bridge={bridge} currentApp={currentApp} />}
        {activeTab === 'journeys' && <JourneysView bridge={bridge} currentApp={currentApp} />}
        {activeTab === 'analytics' && (
          <AnalyticsExportsView
            bridge={bridge}
            currentApp={currentApp}
            jobs={jobs}
            onJobsUpdated={refreshBootstrap}
          />
        )}
        {activeTab === 'tasks' && (
          <TasksView bridge={bridge} tasks={campaignTasks} onRefresh={refreshBootstrap} />
        )}
        {activeTab === 'vault' && (
          <OrgVaultView
            bridge={bridge}
            apps={apps}
            orgKeyConfigured={orgKeyConfigured}
            maskedOrgKey={maskedOrgKey}
            onRefreshBootstrap={refreshBootstrap}
          />
        )}
      </main>
    </div>
  );
}
