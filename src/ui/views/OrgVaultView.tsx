import { useState } from 'react';
import { KeyRound, CheckCircle2, ShieldCheck } from 'lucide-react';
import type { StudioBridge } from '../lib/bridge';
import type { PublicAppProfile } from '../lib/types';

export function OrgVaultView({
  bridge,
  apps,
  orgKeyConfigured,
  maskedOrgKey,
  onRefreshBootstrap,
}: {
  bridge: StudioBridge;
  apps: PublicAppProfile[];
  orgKeyConfigured: boolean;
  maskedOrgKey: string;
  onRefreshBootstrap: () => Promise<void>;
}) {
  const [keyAlias, setKeyAlias] = useState('production');
  const [appName, setAppName] = useState('Production App');
  const [appId, setAppId] = useState('');
  const [restApiKey, setRestApiKey] = useState('');
  const [orgApiKey, setOrgApiKey] = useState('');
  const [orgIdForAudit, setOrgIdForAudit] = useState('');
  const [auditLogs, setAuditLogs] = useState<Record<string, unknown> | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookEvents, setWebhookEvents] = useState('notification.delivered, notification.clicked');
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const saveCredentials = async () => {
    setStatus(null);
    try {
      await bridge.callTool('app_save_vault_credentials', {
        ...(appId.trim()
          ? {
              key: keyAlias.trim() || 'default',
              name: appName.trim() || keyAlias.trim(),
              appId: appId.trim(),
              restApiKey: restApiKey.trim(),
              setCurrent: true,
            }
          : {}),
        ...(orgApiKey.trim() ? { orgApiKey: orgApiKey.trim() } : {}),
      });
      setRestApiKey('');
      setOrgApiKey('');
      setStatus({ kind: 'ok', text: 'Credentials saved securely to server vault (never exposed to LLM context).' });
      await onRefreshBootstrap();
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to save credentials' });
    }
  };

  const testApp = async (targetKey: string) => {
    setStatus(null);
    try {
      const res = await bridge.callTool<{ message?: string }>('app_test_connection', { appKey: targetKey });
      setStatus({ kind: 'ok', text: res.message || `Connected to ${targetKey}` });
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Connection test failed' });
    }
  };

  const createWebhook = async () => {
    if (!webhookUrl.trim()) return;
    setStatus(null);
    try {
      const eventTypes = webhookEvents.split(',').map((s) => s.trim()).filter(Boolean);
      await bridge.callTool('create_webhook', { url: webhookUrl.trim(), eventTypes });
      setStatus({ kind: 'ok', text: `Webhook created for ${webhookUrl.trim()}` });
      setWebhookUrl('');
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to create webhook' });
    }
  };

  const fetchAudit = async () => {
    if (!orgIdForAudit.trim()) return;
    setStatus(null);
    try {
      const res = await bridge.callTool<Record<string, unknown>>('list_audit_logs', {
        organizationId: orgIdForAudit.trim(),
        limit: 20,
      });
      setAuditLogs(res);
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Audit log fetch failed' });
    }
  };

  return (
    <div className="os-split">
      <div className="os-card">
        <div className="os-card-header">
          <h3 className="os-card-title">
            <KeyRound size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            Server-Side Credential Vault
          </h3>
          <span className={`os-badge ${orgKeyConfigured ? 'ok' : 'warn'}`}>
            Org Key: {orgKeyConfigured ? maskedOrgKey : 'Not Set'}
          </span>
        </div>

        <p style={{ margin: 0, fontSize: 11.5, color: 'var(--fg-2)' }}>
          Keys added here are stored in your local server vault via an app-only tool and are never sent to the AI model.
        </p>

        <div className="os-grid">
          <div className="os-field">
            <label>App Alias</label>
            <input className="os-input" value={keyAlias} onChange={(e) => setKeyAlias(e.target.value)} />
          </div>
          <div className="os-field">
            <label>Display Name</label>
            <input className="os-input" value={appName} onChange={(e) => setAppName(e.target.value)} />
          </div>
        </div>

        <div className="os-field">
          <label>OneSignal App ID</label>
          <input className="os-input" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value={appId} onChange={(e) => setAppId(e.target.value)} />
        </div>

        <div className="os-field">
          <label>REST API Key</label>
          <input type="password" className="os-input" placeholder="os_v2_app_..." value={restApiKey} onChange={(e) => setRestApiKey(e.target.value)} />
        </div>

        <div className="os-field">
          <label>Organization API Key (optional)</label>
          <input type="password" className="os-input" placeholder="os_v2_org_..." value={orgApiKey} onChange={(e) => setOrgApiKey(e.target.value)} />
        </div>

        <div className="os-row">
          <button type="button" className="os-btn" onClick={() => void saveCredentials()}>
            <ShieldCheck size={14} /> Save to Vault
          </button>
        </div>

        {status && <div className={`os-alert ${status.kind}`}>{status.text}</div>}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="os-card">
          <h3 className="os-card-title">Configured Apps ({apps.length})</h3>
          <table className="os-table">
            <thead>
              <tr>
                <th>Alias</th>
                <th>App ID</th>
                <th>Key</th>
                <th>Test</th>
              </tr>
            </thead>
            <tbody>
              {apps.map((a) => (
                <tr key={a.key}>
                  <td><strong>{a.name}</strong> {a.isCurrent && <span className="os-badge ok">Active</span>}</td>
                  <td><code>{a.appId.slice(0, 12)}...</code></td>
                  <td><code>{a.maskedRestKey}</code></td>
                  <td>
                    <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => void testApp(a.key)}>
                      <CheckCircle2 size={13} /> Test
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="os-card">
          <h3 className="os-card-title">Create OneSignal Webhook</h3>
          <div className="os-field">
            <label>Webhook HTTPS URL</label>
            <input
              className="os-input"
              placeholder="https://api.example.com/onesignal/webhook"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
            />
          </div>
          <div className="os-field">
            <label>Event Types (comma-separated)</label>
            <input className="os-input" value={webhookEvents} onChange={(e) => setWebhookEvents(e.target.value)} />
          </div>
          <div>
            <button type="button" className="os-btn os-btn-sm" onClick={() => void createWebhook()}>
              Create Webhook
            </button>
          </div>
        </div>

        <div className="os-card">
          <h3 className="os-card-title">Organization Security Audit Logs</h3>
          <div className="os-row">
            <input
              className="os-input"
              style={{ flex: 1 }}
              placeholder="Organization ID..."
              value={orgIdForAudit}
              onChange={(e) => setOrgIdForAudit(e.target.value)}
            />
            <button type="button" className="os-btn os-btn-sm" onClick={() => void fetchAudit()}>
              Load Audit Logs
            </button>
          </div>
          {auditLogs && (
            <pre style={{ margin: 0, fontSize: 11, overflow: 'auto', maxHeight: 220 }}>
              {JSON.stringify(auditLogs, null, 2)}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
