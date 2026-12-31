import { useEffect, useState } from 'react';
import { RefreshCw, Pause, Play } from 'lucide-react';
import type { StudioBridge } from '../lib/bridge';
import type { PublicAppProfile } from '../lib/types';

export function TemplatesInAppView({ bridge, currentApp }: { bridge: StudioBridge; currentApp: PublicAppProfile | null }) {
  const [templates, setTemplates] = useState<Record<string, unknown>[]>([]);
  const [iams, setIams] = useState<Record<string, unknown>[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!currentApp) return;
    setError(null);
    try {
      const [tRes, iRes] = await Promise.all([
        bridge.callTool<{ templates?: Record<string, unknown>[] }>('view_templates', { appKey: currentApp.key }),
        bridge.callTool<{ in_app_messages?: Record<string, unknown>[] }>('list_in_app_messages', { appKey: currentApp.key }),
      ]);
      setTemplates(tRes.templates ?? []);
      setIams(iRes.in_app_messages ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load templates/IAMs');
    }
  };

  useEffect(() => {
    void load();
  }, [currentApp?.key]);

  const toggleIam = async (id: string, currentlyEnabled: boolean) => {
    if (!currentApp) return;
    try {
      await bridge.callTool('pause_or_resume_in_app_message', {
        appKey: currentApp.key,
        inAppMessageId: id,
        enabled: !currentlyEnabled,
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle In-App Message');
    }
  };

  return (
    <div className="os-split">
      <div className="os-card">
        <div className="os-card-header">
          <h3 className="os-card-title">Templates ({templates.length})</h3>
          <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => void load()}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
        {error && <div className="os-alert err">{error}</div>}
        <table className="os-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Channel</th>
              <th>ID</th>
            </tr>
          </thead>
          <tbody>
            {templates.map((t) => (
              <tr key={String(t.id)}>
                <td>{String(t.name ?? 'Untitled')}</td>
                <td><span className="os-badge">{String(t.channel ?? 'push')}</span></td>
                <td><code>{String(t.id ?? '').slice(0, 10)}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="os-card">
        <h3 className="os-card-title">In-App Messages ({iams.length})</h3>
        <table className="os-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Status</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {iams.map((m) => {
              const id = String(m.id ?? '');
              const enabled = Boolean(m.is_active ?? m.enabled ?? true);
              return (
                <tr key={id}>
                  <td>{String(m.name ?? id)}</td>
                  <td>
                    <span className={`os-badge ${enabled ? 'ok' : 'warn'}`}>
                      {enabled ? 'Active' : 'Paused'}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="os-btn os-btn-sm os-btn-ghost"
                      onClick={() => void toggleIam(id, enabled)}
                    >
                      {enabled ? <Pause size={13} /> : <Play size={13} />}
                      {enabled ? 'Pause' : 'Resume'}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
