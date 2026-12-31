import { useEffect, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import type { StudioBridge } from '../lib/bridge';
import type { PublicAppProfile } from '../lib/types';

interface FilterRule {
  field: 'tag' | 'session_count' | 'language' | 'country';
  key?: string;
  relation: '=' | '!=' | '>' | '<';
  value: string;
}

export function AudienceView({ bridge, currentApp }: { bridge: StudioBridge; currentApp: PublicAppProfile | null }) {
  const [segments, setSegments] = useState<Record<string, unknown>[]>([]);
  const [segName, setSegName] = useState('VIP Engaged Users');
  const [rules, setRules] = useState<FilterRule[]>([
    { field: 'tag', key: 'plan', relation: '=', value: 'pro' },
  ]);
  const [aliasId, setAliasId] = useState('');
  const [userResult, setUserResult] = useState<Record<string, unknown> | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const loadSegments = async () => {
    if (!currentApp) return;
    try {
      const res = await bridge.callTool<{ segments?: Record<string, unknown>[] }>('view_segments', {
        appKey: currentApp.key,
      });
      setSegments(res.segments ?? []);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to load segments');
    }
  };

  useEffect(() => {
    void loadSegments();
  }, [currentApp?.key]);

  const createSegment = async () => {
    if (!currentApp || !segName.trim()) return;
    try {
      const filters = rules.map((r) => ({
        field: r.field,
        ...(r.field === 'tag' && r.key ? { key: r.key } : {}),
        relation: r.relation,
        value: r.value,
      }));
      await bridge.callTool('create_segment', {
        appKey: currentApp.key,
        name: segName.trim(),
        filters,
      });
      setStatus(`Created segment "${segName}".`);
      await loadSegments();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Failed to create segment');
    }
  };

  const lookupUser = async () => {
    if (!currentApp || !aliasId.trim()) return;
    try {
      const res = await bridge.callTool<Record<string, unknown>>('view_user', {
        appKey: currentApp.key,
        aliasLabel: 'external_id',
        aliasId: aliasId.trim(),
      });
      setUserResult(res);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'User lookup failed');
    }
  };

  return (
    <div className="os-split">
      <div className="os-card">
        <h3 className="os-card-title">Visual Segment Filter Builder</h3>
        <div className="os-field">
          <label>New Segment Name</label>
          <input className="os-input" value={segName} onChange={(e) => setSegName(e.target.value)} />
        </div>
        {rules.map((rule, idx) => (
          <div key={idx} className="os-row">
            <select
              className="os-select"
              style={{ width: 130 }}
              value={rule.field}
              onChange={(e) => {
                const next = [...rules];
                next[idx] = { ...rule, field: e.target.value as FilterRule['field'] };
                setRules(next);
              }}
            >
              <option value="tag">Tag</option>
              <option value="session_count">Sessions</option>
              <option value="language">Language</option>
              <option value="country">Country</option>
            </select>
            {rule.field === 'tag' && (
              <input
                className="os-input"
                style={{ width: 110 }}
                placeholder="key"
                value={rule.key ?? ''}
                onChange={(e) => {
                  const next = [...rules];
                  next[idx] = { ...rule, key: e.target.value };
                  setRules(next);
                }}
              />
            )}
            <select
              className="os-select"
              style={{ width: 70 }}
              value={rule.relation}
              onChange={(e) => {
                const next = [...rules];
                next[idx] = { ...rule, relation: e.target.value as FilterRule['relation'] };
                setRules(next);
              }}
            >
              <option value="=">=</option>
              <option value="!=">!=</option>
              <option value=">">&gt;</option>
              <option value="<">&lt;</option>
            </select>
            <input
              className="os-input"
              style={{ flex: 1 }}
              placeholder="value"
              value={rule.value}
              onChange={(e) => {
                const next = [...rules];
                next[idx] = { ...rule, value: e.target.value };
                setRules(next);
              }}
            />
            <button
              type="button"
              className="os-btn os-btn-sm os-btn-ghost"
              onClick={() => setRules(rules.filter((_, i) => i !== idx))}
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
        <div className="os-row">
          <button
            type="button"
            className="os-btn os-btn-sm os-btn-ghost"
            onClick={() => setRules([...rules, { field: 'tag', key: '', relation: '=', value: '' }])}
          >
            <Plus size={13} /> Add Rule
          </button>
          <button type="button" className="os-btn os-btn-sm" onClick={() => void createSegment()}>
            Save Segment
          </button>
        </div>

        <h4 style={{ margin: '10px 0 4px' }}>Existing Segments ({segments.length})</h4>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {segments.map((s) => (
            <span key={String(s.id ?? s.name)} className="os-badge">
              {String(s.name)}
            </span>
          ))}
        </div>
      </div>

      <div className="os-card">
        <h3 className="os-card-title">User v2 & Identity Inspector</h3>
        <div className="os-row">
          <input
            className="os-input"
            style={{ flex: 1 }}
            placeholder="Lookup by external_id..."
            value={aliasId}
            onChange={(e) => setAliasId(e.target.value)}
          />
          <button type="button" className="os-btn os-btn-sm" onClick={() => void lookupUser()}>
            <Search size={13} /> Lookup
          </button>
        </div>
        {status && <div className="os-alert">{status}</div>}
        {userResult && (
          <pre style={{ margin: 0, fontSize: 11, overflow: 'auto', maxHeight: 360 }}>
            {JSON.stringify(userResult, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
