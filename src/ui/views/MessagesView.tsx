import { useEffect, useState } from 'react';
import { RefreshCw, XCircle, Paperclip } from 'lucide-react';
import type { StudioBridge } from '../lib/bridge';
import type { PublicAppProfile } from '../lib/types';

export function MessagesView({ bridge, currentApp }: { bridge: StudioBridge; currentApp: PublicAppProfile | null }) {
  const [messages, setMessages] = useState<Record<string, unknown>[]>([]);
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!currentApp) return;
    setLoading(true);
    setError(null);
    try {
      const res = await bridge.callTool<{ notifications?: Record<string, unknown>[] }>('view_messages', {
        appKey: currentApp.key,
        limit: 25,
      });
      setMessages(res.notifications ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load messages');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [currentApp?.key]);

  const inspect = async (id: string) => {
    if (!currentApp) return;
    try {
      const res = await bridge.callTool<{ notification?: Record<string, unknown> }>('view_message_details', {
        appKey: currentApp.key,
        notificationId: id,
      });
      setSelected(res.notification ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load details');
    }
  };

  const cancel = async (id: string) => {
    if (!currentApp) return;
    try {
      await bridge.callTool('cancel_message', { appKey: currentApp.key, notificationId: id });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancel failed');
    }
  };

  return (
    <div className="os-split">
      <div className="os-card">
        <div className="os-card-header">
          <h3 className="os-card-title">Sent & Scheduled Messages</h3>
          <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
        {error && <div className="os-alert err">{error}</div>}
        <table className="os-table">
          <thead>
            <tr>
              <th>Message</th>
              <th>Delivered</th>
              <th>Failed</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {messages.map((m) => {
              const id = String(m.id ?? '');
              const headings = m.headings as Record<string, string> | undefined;
              const contents = m.contents as Record<string, string> | undefined;
              return (
                <tr key={id}>
                  <td>{headings?.en || contents?.en || id.slice(0, 12)}</td>
                  <td>{String(m.successful ?? 0)}</td>
                  <td>{String(m.failed ?? 0)}</td>
                  <td className="os-row">
                    <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => void inspect(id)}>
                      Inspect
                    </button>
                    <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => void cancel(id)} title="Cancel scheduled">
                      <XCircle size={13} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="os-card">
        <div className="os-card-header">
          <h3 className="os-card-title">Message Inspector</h3>
          {selected && bridge.canUpdateContext && (
            <button
              type="button"
              className="os-btn os-btn-sm os-btn-ghost"
              onClick={() =>
                void bridge.attachContextPill(
                  `Message ${String(selected.id).slice(0, 8)}`,
                  JSON.stringify(selected, null, 2)
                )
              }
            >
              <Paperclip size={13} /> Attach to Chat
            </button>
          )}
        </div>
        {selected ? (
          <pre style={{ margin: 0, fontSize: 11, overflow: 'auto', maxHeight: 420 }}>
            {JSON.stringify(selected, null, 2)}
          </pre>
        ) : (
          <div style={{ color: 'var(--fg-3)' }}>Select a message to inspect platform delivery breakdown.</div>
        )}
      </div>
    </div>
  );
}
