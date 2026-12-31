import { useEffect, useState } from 'react';
import { Send, Users, Eye, CheckCircle2, Sparkles, Bookmark } from 'lucide-react';
import type { StudioBridge } from '../lib/bridge';
import type { PublicAppProfile, SavedDraft } from '../lib/types';

interface ComposerViewProps {
  bridge: StudioBridge;
  currentApp: PublicAppProfile | null;
  drafts: SavedDraft[];
  onRefreshBootstrap: () => Promise<void>;
}

export function ComposerView({ bridge, currentApp, drafts, onRefreshBootstrap }: ComposerViewProps) {
  const [channel, setChannel] = useState<'push' | 'email' | 'sms'>('push');
  const [title, setTitle] = useState('Weekend Flash Offer');
  const [body, setBody] = useState('Tap to unlock 20% off your next order.');
  const [segmentsText, setSegmentsText] = useState('Subscribed Users');
  const [externalIdsText, setExternalIdsText] = useState('');
  const [url, setUrl] = useState('');
  const [playbook, setPlaybook] = useState<'promotion' | 'reengagement' | 'cart_rescue' | 'release_notes' | 'outage' | 'winback'>('promotion');
  const [variants, setVariants] = useState<Array<{ tone: string; headline: string; body: string }>>([]);
  const [estimate, setEstimate] = useState<number | null>(null);
  const [pendingConfirmToken, setPendingConfirmToken] = useState<string | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Progressive streaming preview when LLM streams arguments into a composer/send tool
  useEffect(() => {
    const partial = bridge.partialArgs;
    if (!partial) return;
    if (typeof partial.title === 'string') setTitle(partial.title);
    if (typeof partial.subject === 'string') setTitle(partial.subject);
    if (typeof partial.message === 'string') setBody(partial.message);
    if (typeof partial.emailBody === 'string') setBody(partial.emailBody);
  }, [bridge.partialArgs]);

  const parseList = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  const runEstimate = async () => {
    if (!currentApp) return;
    setBusy(true);
    setStatus(null);
    try {
      const segments = parseList(segmentsText);
      const extIds = parseList(externalIdsText);
      const res = await bridge.callTool<{ estimate?: { estimated_recipients?: number } }>(
        'estimate_notification_recipients',
        {
          appKey: currentApp.key,
          ...(segments.length ? { includedSegments: segments } : {}),
          ...(extIds.length ? { includeAliases: { external_id: extIds } } : {}),
        }
      );
      setEstimate(res.estimate?.estimated_recipients ?? 0);
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Estimation failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async (confirmToken?: string) => {
    if (!currentApp) return;
    setBusy(true);
    setStatus(null);
    try {
      const segments = parseList(segmentsText);
      const extIds = parseList(externalIdsText);

      if (channel === 'push') {
        const res = await bridge.callTool<Record<string, unknown>>('send_push_notification', {
          appKey: currentApp.key,
          title: title || undefined,
          message: body,
          ...(segments.length ? { segments } : {}),
          ...(extIds.length ? { externalIds: extIds } : {}),
          ...(url ? { url } : {}),
          ...(confirmToken ? { confirmationToken: confirmToken } : {}),
        });
        if (res.confirmationRequired && typeof res.confirmationToken === 'string') {
          setPendingConfirmToken(res.confirmationToken);
          setStatus({ kind: 'ok', text: String(res.summary || 'Please confirm broad segment send.') });
          return;
        }
        setPendingConfirmToken(null);
        setStatus({ kind: 'ok', text: `Push queued! ID: ${String(res.id ?? 'ok')}` });
      } else if (channel === 'email') {
        const res = await bridge.callTool<Record<string, unknown>>('send_email', {
          appKey: currentApp.key,
          subject: title || 'Notification',
          emailBody: body,
          ...(segments.length ? { segments } : {}),
          ...(extIds.length ? { externalIds: extIds } : {}),
        });
        setStatus({ kind: 'ok', text: `Email queued! ID: ${String(res.id ?? 'ok')}` });
      } else {
        const res = await bridge.callTool<Record<string, unknown>>('send_sms', {
          appKey: currentApp.key,
          message: body,
          ...(segments.length ? { segments } : {}),
          ...(extIds.length ? { externalIds: extIds } : {}),
        });
        setStatus({ kind: 'ok', text: `SMS queued! ID: ${String(res.id ?? 'ok')}` });
      }
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Send failed' });
    } finally {
      setBusy(false);
    }
  };

  const generatePlaybookCopy = async () => {
    setBusy(true);
    try {
      const res = await bridge.callTool<{ variants?: Array<{ tone: string; headline: string; body: string }> }>(
        'generate_campaign_copy',
        { prompt: body || title || 'New campaign', playbook, variants: 2 }
      );
      setVariants(res.variants ?? []);
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Copy generation failed' });
    } finally {
      setBusy(false);
    }
  };

  const saveAsDraft = async () => {
    try {
      await bridge.callTool('save_draft', {
        name: title || `${channel.toUpperCase()} Draft`,
        channel,
        title,
        body,
        segments: parseList(segmentsText),
        ...(url ? { url } : {}),
        favorite: true,
      });
      setStatus({ kind: 'ok', text: 'Saved campaign draft locally.' });
      await onRefreshBootstrap();
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to save draft' });
    }
  };

  return (
    <div className="os-split">
      <div className="os-card">
        <div className="os-card-header">
          <h3 className="os-card-title">Multi-Channel Campaign Composer</h3>
          <div className="os-row">
            {(['push', 'email', 'sms'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                className={`os-btn os-btn-sm ${channel === ch ? '' : 'os-btn-ghost'}`}
                onClick={() => setChannel(ch)}
              >
                {ch.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        <div className="os-row">
          <select
            className="os-select"
            style={{ width: 'auto' }}
            value={playbook}
            onChange={(e) => setPlaybook(e.target.value as typeof playbook)}
          >
            <option value="promotion">Playbook: Promotion</option>
            <option value="reengagement">Playbook: Re-engagement</option>
            <option value="cart_rescue">Playbook: Cart Rescue</option>
            <option value="release_notes">Playbook: Release Notes</option>
            <option value="winback">Playbook: Win-back</option>
            <option value="outage">Playbook: Outage</option>
          </select>
          <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => void generatePlaybookCopy()} disabled={busy}>
            <Sparkles size={13} /> Generate Variants
          </button>
          <button type="button" className="os-btn os-btn-sm os-btn-ghost" onClick={() => void saveAsDraft()}>
            <Bookmark size={13} /> Save Draft
          </button>
        </div>

        {variants.length > 0 && (
          <div className="os-row">
            {variants.map((v, i) => (
              <button
                key={i}
                type="button"
                className="os-btn os-btn-sm os-btn-ghost"
                onClick={() => {
                  setTitle(v.headline);
                  setBody(v.body);
                }}
              >
                Apply {v.tone}
              </button>
            ))}
          </div>
        )}

        {channel !== 'sms' && (
          <div className="os-field">
            <label>{channel === 'email' ? 'Email Subject' : 'Push Heading'}</label>
            <input className="os-input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
        )}

        <div className="os-field">
          <label>{channel === 'email' ? 'Email Body (HTML or Text)' : 'Message Body'}</label>
          <textarea className="os-textarea" value={body} onChange={(e) => setBody(e.target.value)} />
        </div>

        <div className="os-grid">
          <div className="os-field">
            <label>Included Segments (comma-separated)</label>
            <input className="os-input" value={segmentsText} onChange={(e) => setSegmentsText(e.target.value)} />
          </div>
          <div className="os-field">
            <label>External User IDs (optional)</label>
            <input className="os-input" value={externalIdsText} onChange={(e) => setExternalIdsText(e.target.value)} />
          </div>
        </div>

        {channel === 'push' && (
          <div className="os-field">
            <label>Launch URL (optional)</label>
            <input className="os-input" placeholder="https://example.com/offer" value={url} onChange={(e) => setUrl(e.target.value)} />
          </div>
        )}

        <div className="os-row">
          <button type="button" className="os-btn os-btn-ghost" onClick={() => void runEstimate()} disabled={busy || !currentApp}>
            <Users size={14} /> Estimate Recipients
          </button>
          {estimate !== null && <span className="os-badge ok">Estimated: {estimate.toLocaleString()}</span>}
          {!pendingConfirmToken ? (
            <button type="button" className="os-btn" onClick={() => void handleSend()} disabled={busy || !currentApp}>
              <Send size={14} /> {busy ? 'Sending...' : `Send ${channel.toUpperCase()}`}
            </button>
          ) : (
            <button
              type="button"
              className="os-btn"
              onClick={() => void handleSend(pendingConfirmToken)}
              disabled={busy}
            >
              <CheckCircle2 size={14} /> Confirm & Send Now
            </button>
          )}
          {bridge.canUpdateContext && (
            <button
              type="button"
              className="os-btn os-btn-ghost"
              onClick={() =>
                void bridge.attachContextPill(
                  `Campaign Draft (${channel})`,
                  `Draft ${channel} campaign "${title}": ${body} -> segments=[${segmentsText}]`
                )
              }
            >
              Attach Draft to Chat
            </button>
          )}
        </div>

        {status && <div className={`os-alert ${status.kind}`}>{status.text}</div>}
      </div>

      <div className="os-card">
        <div className="os-card-header">
          <h3 className="os-card-title">
            <Eye size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            Live {channel.toUpperCase()} Preview
          </h3>
          <span className="os-badge">{currentApp?.name || 'No App'}</span>
        </div>
        <div className="os-device-frame">
          <div style={{ fontSize: 11, color: 'var(--fg-3)', marginBottom: 8 }}>
            {channel === 'push' ? 'iOS / Android Lock Screen' : channel === 'email' ? 'Inbox Preview' : 'SMS Thread'}
          </div>
          <div className="os-push-bubble">
            {channel !== 'sms' && <div style={{ fontWeight: 700, marginBottom: 4 }}>{title || '(No title)'}</div>}
            <div style={{ color: 'var(--fg-2)', whiteSpace: 'pre-wrap' }}>{body || '(Empty body)'}</div>
          </div>
        </div>

        {drafts.length > 0 && (
          <div>
            <h4 style={{ margin: '10px 0 6px', fontSize: 12 }}>Saved Drafts ({drafts.length})</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {drafts.slice(0, 5).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="os-btn os-btn-sm os-btn-ghost"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => {
                    setChannel(d.channel);
                    setTitle(d.title);
                    setBody(d.body);
                    setSegmentsText(d.segments.join(', '));
                    if (d.url) setUrl(d.url);
                  }}
                >
                  <span>{d.name}</span>
                  <span className="os-badge">{d.channel}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
