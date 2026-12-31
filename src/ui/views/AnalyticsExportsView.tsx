import { useEffect, useRef, useState } from 'react';
import { Download, RefreshCw, ShieldAlert } from 'lucide-react';
import type { StudioBridge } from '../lib/bridge';
import type { DurableJob, PublicAppProfile } from '../lib/types';

export function AnalyticsExportsView({
  bridge,
  currentApp,
  jobs,
  onJobsUpdated,
}: {
  bridge: StudioBridge;
  currentApp: PublicAppProfile | null;
  jobs: DurableJob[];
  onJobsUpdated: () => Promise<void>;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(true);
  const [reputation, setReputation] = useState<Record<string, unknown> | null>(null);
  const [domain, setDomain] = useState('');
  const [providerMetrics, setProviderMetrics] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Pause background job polling when off-screen
  useEffect(() => {
    if (!containerRef.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      setVisible(entries.some((e) => e.isIntersecting));
    });
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const hasWorking = jobs.some((j) => j.status === 'working');
    if (!visible || !hasWorking) return;
    const id = setInterval(() => {
      void onJobsUpdated();
    }, 3000);
    return () => clearInterval(id);
  }, [visible, jobs, onJobsUpdated]);

  const loadReputation = async () => {
    if (!currentApp) return;
    setError(null);
    try {
      const res = await bridge.callTool<{ reputation?: Record<string, unknown> }>('get_email_reputation', {
        appKey: currentApp.key,
      });
      setReputation(res.reputation ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reputation lookup failed');
    }
  };

  const loadProviderMetrics = async () => {
    if (!currentApp || !domain.trim()) return;
    setError(null);
    try {
      const end = new Date().toISOString().slice(0, 10);
      const start = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
      const res = await bridge.callTool<Record<string, unknown>>('get_email_provider_metrics', {
        appKey: currentApp.key,
        domain: domain.trim(),
        start,
        end,
      });
      setProviderMetrics(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Provider metrics lookup failed');
    }
  };

  const startExport = async () => {
    if (!currentApp) return;
    try {
      await bridge.callTool('export_subscriptions', { appKey: currentApp.key });
      await onJobsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start export');
    }
  };

  return (
    <div ref={containerRef} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {error && <div className="os-alert err">{error}</div>}
      <div className="os-split">
        <div className="os-card">
          <div className="os-card-header">
            <h3 className="os-card-title">
              <ShieldAlert size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Email Deliverability & Reputation
            </h3>
            <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => void loadReputation()}>
              <RefreshCw size={13} /> Check Reputation
            </button>
          </div>
          <div className="os-row">
            <input
              className="os-input"
              style={{ flex: 1 }}
              placeholder="Sending domain (e.g. mail.example.com)"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
            />
            <button type="button" className="os-btn os-btn-sm" onClick={() => void loadProviderMetrics()}>
              7d ISP Metrics
            </button>
          </div>
          {(reputation || providerMetrics) && (
            <pre style={{ margin: 0, fontSize: 11, overflow: 'auto', maxHeight: 280 }}>
              {JSON.stringify({ reputation, providerMetrics }, null, 2)}
            </pre>
          )}
        </div>

        <div className="os-card">
          <div className="os-card-header">
            <h3 className="os-card-title">Durable CSV Export Jobs</h3>
            <button type="button" className="os-btn os-btn-sm" onClick={() => void startExport()} disabled={!currentApp}>
              <Download size={13} /> Export Subscriptions CSV
            </button>
          </div>
          {jobs.length === 0 ? (
            <div style={{ color: 'var(--fg-3)' }}>No export jobs yet.</div>
          ) : (
            <table className="os-table">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Status</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => (
                  <tr key={j.taskId}>
                    <td><code>{j.taskId.slice(0, 14)}...</code></td>
                    <td><span className={`os-badge ${j.status === 'completed' ? 'ok' : j.status === 'failed' ? 'err' : ''}`}>{j.status}</span></td>
                    <td>{j.result?.csv_file_url ? <a href={String(j.result.csv_file_url)} target="_blank" rel="noreferrer">Download CSV</a> : j.statusMessage}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
