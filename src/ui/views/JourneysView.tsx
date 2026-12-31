import { useEffect, useState } from 'react';
import { GitBranch, RefreshCw, Sparkles } from 'lucide-react';
import type { StudioBridge } from '../lib/bridge';
import type { PublicAppProfile } from '../lib/types';

export function JourneysView({ bridge, currentApp }: { bridge: StudioBridge; currentApp: PublicAppProfile | null }) {
  const [journeys, setJourneys] = useState<Record<string, unknown>[]>([]);
  const [selected, setSelected] = useState<Record<string, unknown> | null>(null);
  const [stats, setStats] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!currentApp) return;
    setError(null);
    try {
      const res = await bridge.callTool<{ journeys?: Record<string, unknown>[] }>('list_journeys', {
        appKey: currentApp.key,
      });
      setJourneys(res.journeys ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load journeys');
    }
  };

  useEffect(() => {
    void load();
  }, [currentApp?.key]);

  const inspectJourney = async (journeyId: string) => {
    if (!currentApp) return;
    try {
      const [jRes, sRes] = await Promise.all([
        bridge.callTool<{ journey?: Record<string, unknown> }>('get_journey', {
          appKey: currentApp.key,
          journeyId,
        }),
        bridge.callTool<{ stats?: Record<string, unknown> }>('get_journey_stats', {
          appKey: currentApp.key,
          journeyId,
        }),
      ]);
      setSelected(jRes.journey ?? null);
      setStats(sRes.stats ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load journey DAG');
    }
  };

  const nodes = Array.isArray((selected as any)?.nodes) ? ((selected as any).nodes as Record<string, unknown>[]) : [];

  return (
    <div className="os-split">
      <div className="os-card">
        <div className="os-card-header">
          <h3 className="os-card-title">Automation Journeys ({journeys.length})</h3>
          <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => void load()}>
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
        {error && <div className="os-alert err">{error}</div>}
        <table className="os-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Status</th>
              <th>Inspect</th>
            </tr>
          </thead>
          <tbody>
            {journeys.map((j) => {
              const id = String(j.id ?? '');
              return (
                <tr key={id}>
                  <td>{String(j.name ?? id)}</td>
                  <td><span className="os-badge">{String(j.status ?? 'unknown')}</span></td>
                  <td>
                    <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => void inspectJourney(id)}>
                      <GitBranch size={13} /> DAG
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
          <h3 className="os-card-title">Journey DAG & Funnel</h3>
          {selected && bridge.canMessage && (
            <button
              type="button"
              className="os-btn os-btn-sm"
              onClick={() =>
                void bridge.sendMessage(
                  `Analyze Journey "${String((selected as any).name ?? (selected as any).id)}" and suggest conversion improvements.`
                )
              }
            >
              <Sparkles size={13} /> Ask AI to Optimize
            </button>
          )}
        </div>
        {!selected ? (
          <div style={{ color: 'var(--fg-3)' }}>Select a Journey to inspect its nodes and funnel metrics.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {nodes.length > 0 ? (
              nodes.map((n, idx) => (
                <div key={String(n.id ?? idx)} className="os-dag-node">
                  <div style={{ fontWeight: 700 }}>{String(n.type ?? n.name ?? `Node ${idx + 1}`)}</div>
                  <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>ID: {String(n.id ?? '—')}</div>
                </div>
              ))
            ) : (
              <pre style={{ margin: 0, fontSize: 11, overflow: 'auto', maxHeight: 320 }}>
                {JSON.stringify({ journey: selected, stats }, null, 2)}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
