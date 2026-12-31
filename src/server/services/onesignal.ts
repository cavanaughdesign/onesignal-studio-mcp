/**
 * OneSignal REST & v5.23 Node SDK Service.
 *
 * Wraps @onesignal/node-onesignal DefaultApi with:
 *   - Multi-app REST API Key + Organization API Key routing
 *   - Idempotent createNotificationWithRetry support
 *   - AbortSignal propagation & timeout enforcement
 *   - Secret-safe error sanitization with correlation IDs
 *   - Legacy /players REST compatibility helpers
 */

import { randomBytes } from 'node:crypto';
import * as OneSignal from '@onesignal/node-onesignal';
import type { AppVault, StoredAppProfile } from '../config/vault.js';

export class OneSignalDomainError extends Error {
  public readonly correlationId: string;
  public readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = 'OneSignalDomainError';
    this.correlationId = `os_${randomBytes(6).toString('hex')}`;
    this.statusCode = statusCode;
  }
}

export function sanitizeOneSignalError(err: unknown, context: string): OneSignalDomainError {
  if (err instanceof OneSignalDomainError) return err;
  const raw = err as {
    code?: number;
    status?: number;
    statusCode?: number;
    message?: string;
    body?: unknown;
  };
  const status = raw?.code ?? raw?.status ?? raw?.statusCode;
  let detail = raw?.message || 'Upstream OneSignal API request failed';

  // Extract safe API error messages if present in ApiException body
  if (raw?.body) {
    try {
      const parsed = typeof raw.body === 'string' ? JSON.parse(raw.body) : raw.body;
      if (parsed && typeof parsed === 'object') {
        const errs = (parsed as { errors?: unknown }).errors;
        if (Array.isArray(errs)) {
          detail = errs.map((e) => (typeof e === 'string' ? e : JSON.stringify(e))).join('; ');
        } else if (typeof (parsed as { message?: unknown }).message === 'string') {
          detail = (parsed as { message: string }).message;
        }
      }
    } catch {
      // Keep default detail if body isn't JSON
    }
  }

  // Strip any accidental bearer/key strings
  detail = detail.replace(/(Basic|Key|Bearer)\s+[A-Za-z0-9+/=._-]+/gi, '$1 [REDACTED]');
  const domainErr = new OneSignalDomainError(`${context}: ${detail}`, status);
  console.error(`[onesignal-mcp] [${domainErr.correlationId}] ${context} failed (status=${status ?? 'unknown'}): ${detail}`);
  return domainErr;
}

export class OneSignalService {
  constructor(public readonly vault: AppVault) {}

  public requireApp(appKey?: string): StoredAppProfile {
    const profile = this.vault.resolveApp(appKey);
    if (!profile) {
      throw new OneSignalDomainError(
        'No OneSignal app configured. Open OneSignal Studio → Org & Vault to add an App ID and REST API Key, or set ONESIGNAL_APP_ID and ONESIGNAL_REST_API_KEY in .env.'
      );
    }
    return profile;
  }

  public getAppClient(appKey?: string): { api: OneSignal.DefaultApi; profile: StoredAppProfile } {
    const profile = this.requireApp(appKey);
    const orgKey = this.vault.getOrgApiKey();
    const config = OneSignal.createConfiguration({
      restApiKey: profile.restApiKey,
      ...(orgKey ? { organizationApiKey: orgKey } : {}),
    });
    return { api: new OneSignal.DefaultApi(config), profile };
  }

  public getOrgClient(): OneSignal.DefaultApi {
    const orgKey = this.vault.getOrgApiKey();
    if (!orgKey) {
      throw new OneSignalDomainError(
        'Organization API Key is not configured. Add it in OneSignal Studio → Org & Vault or set ONESIGNAL_ORG_API_KEY in .env.'
      );
    }
    const config = OneSignal.createConfiguration({
      organizationApiKey: orgKey,
    });
    return new OneSignal.DefaultApi(config);
  }

  /**
   * Tests connectivity against OneSignal for a specific app (or current app)
   * without leaking credentials.
   */
  public async testAppConnection(appKey?: string): Promise<{
    ok: boolean;
    appId: string;
    appName: string;
    message?: string;
  }> {
    const { api, profile } = this.getAppClient(appKey);
    try {
      const slice = await api.getNotifications(profile.appId, 1, 0);
      return {
        ok: true,
        appId: profile.appId,
        appName: profile.name,
        message: `Connected (${slice.total_count ?? 0} total notifications in history)`,
      };
    } catch (err) {
      const sanitized = sanitizeOneSignalError(err, 'Connection test');
      return {
        ok: false,
        appId: profile.appId,
        appName: profile.name,
        message: sanitized.message,
      };
    }
  }

  /**
   * Direct REST helper for legacy /players endpoints not present in v5.23 OpenAPI models.
   */
  public async legacyRest<T = Record<string, unknown>>(options: {
    method: 'GET' | 'POST' | 'PUT' | 'DELETE';
    path: string;
    appKey?: string;
    query?: Record<string, string | number | undefined>;
    body?: Record<string, unknown>;
    signal?: AbortSignal;
  }): Promise<T> {
    const profile = this.requireApp(options.appKey);
    const url = new URL(`https://api.onesignal.com/api/v1/${options.path.replace(/^\/+/, '')}`);
    if (options.query) {
      for (const [k, v] of Object.entries(options.query)) {
        if (v !== undefined) url.searchParams.set(k, String(v));
      }
    }
    if ((options.method === 'GET' || options.method === 'DELETE') && !url.searchParams.has('app_id')) {
      url.searchParams.set('app_id', profile.appId);
    }

    const payload =
      options.body && (options.method === 'POST' || options.method === 'PUT')
        ? { app_id: profile.appId, ...options.body }
        : options.body;

    const authHeader = profile.restApiKey.startsWith('os_v2_')
      ? `Key ${profile.restApiKey}`
      : `Basic ${Buffer.from(`${profile.restApiKey}:`).toString('base64')}`;

    const timeoutSignal = AbortSignal.timeout(30_000);
    const combinedSignal = options.signal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;

    const res = await fetch(url.toString(), {
      method: options.method,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      signal: combinedSignal,
    });

    const text = await res.text();
    let parsed: unknown = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }

    if (!res.ok) {
      throw sanitizeOneSignalError(
        { status: res.status, body: parsed, message: `HTTP ${res.status}` },
        `Legacy REST ${options.method} ${options.path}`
      );
    }
    return parsed as T;
  }
}
