import { useEffect, useState } from 'react';
import { RefreshCw, Send, Users, GitBranch, ShieldCheck, ArrowUpRight } from 'lucide-react';
import type { StudioBridge } from '../lib/bridge';
import type { DurableJob, PublicAppProfile, StudioTab } from '../lib/types';

interface OverviewViewProps {
  bridge: StudioBridge;
  currentApp: PublicAppProfile | null;
  jobs: DurableJob[];
  onNavigate: (tab: StudioTab) => void;
}

export function OverviewView({ bridge, currentApp, jobs, onNavigate }: OverviewViewProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentMessages, setRecentMessages] = useState<Record<string, unknown>[]>([]);
  const [segmentsCount, setSegmentsCount] = useState<number | null>(null);
  const [journeysCount, setJourneysCount] = useState<number | null>(null);
  const [reputation, setReputation] = useState<Record<string, unknown> | null>(null);

  const loadOverview = async () => {
    if (!currentApp) return;
    setLoading(true);
    setError(null);
    try {
      const [msgRes, segRes] = await Promise.all([
        bridge.callTool<{ notifications?: Record<string, unknown>[] }>('view_messages', {
          appKey: currentApp.key,
          limit: 5,
        }),
        bridge.callTool<{ segments?: unknown[] }>('view_segments', {
          appKey: currentApp.key,
          limit: 50,
        }),
      ]);
      setRecentMessages(msgRes.notifications ?? []);
      setSegmentsCount(segRes.segments?.length ?? 0);

      // Optional v5.23 endpoints (best-effort)
      bridge
        .callTool<{ journeys?: unknown[] }>('list_journeys', { appKey: currentApp.key, limit: 25 })
        .then((j) => setJourneysCount(j.journeys?.length ?? 0))
        .catch(() => setJourneysCount(null));

      bridge
        .callTool<{ reputation?: Record<string, unknown> }>('get_email_reputation', { appKey: currentApp.key })
        .then((r) => setReputation(r.reputation ?? null))
        .catch(() => setReputation(null));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load overview');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, [currentApp?.key]);

  if (!currentApp) {
    return (
      <div className="os-card">
        <h3 className="os-card-title">Welcome to OneSignal Studio</h3>
        <p style={{ color: 'var(--fg-2)', margin: 0 }}>
          No OneSignal app is configured yet. Add your App ID and REST API Key in the Credential Vault to begin.
        </p>
        <div>
          <button type="button" className="os-btn" onClick={() => onNavigate('vault')}>
            <ShieldCheck size={14} /> Open Credential Vault
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="os-card-header">
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>{currentApp.name} Command Center</h2>
          <span style={{ color: 'var(--fg-3)', fontSize: 11 }}>App ID: {currentApp.appId}</span>
        </div>
        <div className="os-row">
          <button type="button" className="os-btn os-btn-ghost" onClick={() => void loadOverview()} disabled={loading}>
            <RefreshCw size={14} /> {loading ? 'Refreshing...' : 'Refresh'}
          </button>
          <button type="button" className="os-btn" onClick={() => onNavigate('composer')}>
            <Send size={14} /> New Campaign
          </button>
        </div>
      </div>

      {error && <div className="os-alert err">{error}</div>}

      <div className="os-grid">
        <div className="os-card">
          <span className="os-kpi-label">Recent Sends</span>
          <span className="os-kpi-value">{recentMessages.length}</span>
          <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => onNavigate('messages')}>
            Explore Messages <ArrowUpRight size={13} />
          </button>
        </div>
        <div className="os-card">
          <span className="os-kpi-label">Segments</span>
          <span className="os-kpi-value">{segmentsCount ?? '—'}</span>
          <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => onNavigate('audience')}>
            <Users size={13} /> Filter Builder
          </button>
        </div>
        <div className="os-card">
          <span className="os-kpi-label">Active Journeys</span>
          <span className="os-kpi-value">{journeysCount ?? '—'}</span>
          <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => onNavigate('journeys')}>
            <GitBranch size={13} /> Inspect DAGs
          </button>
        </div>
        <div className="os-card">
          <span className="os-kpi-label">Durable Export Jobs</span>
          <span className="os-kpi-value">{jobs.length}</span>
          <span style={{ fontSize: 11, color: 'var(--fg-3)' }}>
            {reputation ? 'Email reputation available' : 'View exports in Analytics'}
          </span>
        </div>
      </div>

      <div className="os-card">
        <div className="os-card-header">
          <h3 className="os-card-title">Recent Notifications</h3>
          {bridge.canMessage && (
            <button
              type="button"
              className="os-btn os-btn-sm os-btn-ghost"
              onClick={() =>
                void bridge.sendMessage(
                  `Summarize the delivery performance of the latest notifications for app "${currentApp.key}".`
                )
              }
            >
              Ask AI to Analyze
            </button>
          )}
        </div>
        {recentMessages.length === 0 ? (
          <div style={{ color: 'var(--fg-3)' }}>No recent messages found.</div>
        ) : (
          <table className="os-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Title / Content</th>
                <th>Successful</th>
                <th>Converted</th>
              </tr>
            </thead>
            <tbody>
              {recentMessages.map((m) => {
                const id = String(m.id ?? '');
                const headings = m.headings as Record<string, string> | undefined;
                const contents = m.contents as Record<string, string> | undefined;
                return (
                  <tr key={id}>
                    <td><code>{id.slice(0, 8)}...</code></td>
                    <td>{headings?.en || contents?.en || '(Email / Template)'}</td>
                    <td>{String(m.successful ?? 0)}</td>
                    <td>{String(m.converted ?? 0)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
