/**
 * Short-lived, single-use opaque handoff tokens for transferring non-secret UI state
 * (e.g. active tab, appKey, composer draft) when popping out to standalone browser mode.
 * Never stores or transmits API keys or credentials.
 */

import { randomBytes } from 'node:crypto';

export interface HandoffPayload {
  view?: string;
  appKey?: string;
  entityId?: string;
  draft?: Record<string, unknown>;
}

interface StoredHandoff {
  payload: HandoffPayload;
  expiresAt: number;
}

export class HandoffStore {
  private readonly entries = new Map<string, StoredHandoff>();
  private readonly ttlMs: number;

  constructor(ttlMs = 120_000) {
    this.ttlMs = ttlMs;
  }

  public create(payload: HandoffPayload): { token: string; expiresAt: number } {
    this.prune();
    const token = randomBytes(24).toString('base64url');
    const expiresAt = Date.now() + this.ttlMs;
    this.entries.set(token, { payload, expiresAt });
    return { token, expiresAt };
  }

  public consume(token: string): HandoffPayload | null {
    this.prune();
    const entry = this.entries.get(token);
    if (!entry) return null;
    this.entries.delete(token);
    if (Date.now() > entry.expiresAt) return null;
    return entry.payload;
  }

  private prune(): void {
    const now = Date.now();
    for (const [token, entry] of this.entries.entries()) {
      if (now > entry.expiresAt) {
        this.entries.delete(token);
      }
    }
  }
}
