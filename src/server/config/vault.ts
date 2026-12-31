/**
 * Multi-App Credential Vault.
 *
 * Loads app profiles from:
 *   1. Environment variables (.env): ONESIGNAL_APP_ID / ONESIGNAL_REST_API_KEY / ONESIGNAL_API_KEY
 *      and dynamic pairs ONESIGNAL_<ALIAS>_APP_ID + ONESIGNAL_<ALIAS>_API_KEY (or _REST_API_KEY).
 *   2. Persisted <dataDir>/vault.json (managed via app-only UI tools, never via LLM tool args).
 *
 * Public methods return only sanitized PublicAppProfile objects (masked keys).
 */

import { chmodSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnvOnce, redactSecret } from './env.js';

export interface StoredAppProfile {
  key: string;
  name: string;
  appId: string;
  restApiKey: string;
  source: 'env' | 'vault';
}

export interface PublicAppProfile {
  key: string;
  name: string;
  appId: string;
  hasRestKey: boolean;
  maskedRestKey: string;
  source: 'env' | 'vault';
  isCurrent: boolean;
}

interface VaultDiskFormat {
  version: 1;
  currentAppKey: string | null;
  orgApiKey?: string;
  apps: Record<string, { name: string; appId: string; restApiKey: string }>;
}

export class AppVault {
  private readonly vaultPath: string;
  private apps = new Map<string, StoredAppProfile>();
  private currentAppKey: string | null = null;
  private orgApiKey: string = '';

  constructor(dataDir: string, env: NodeJS.ProcessEnv = process.env) {
    loadEnvOnce();
    this.vaultPath = join(dataDir, 'vault.json');
    this.reload(env);
  }

  public reload(env: NodeJS.ProcessEnv = process.env): void {
    this.apps.clear();
    this.currentAppKey = null;
    this.orgApiKey = (env.ONESIGNAL_ORGANIZATION_API_KEY || env.ONESIGNAL_ORG_API_KEY || '').trim();

    // 1. Discover named env app pairs: ONESIGNAL_<NAME>_APP_ID + ONESIGNAL_<NAME>_(REST_)?API_KEY
    for (const [envKey, envVal] of Object.entries(env)) {
      const match = /^ONESIGNAL_([A-Z0-9_]+)_APP_ID$/.exec(envKey);
      if (!match || !envVal?.trim()) continue;
      const rawAlias = match[1];
      if (!rawAlias || rawAlias === 'ORG' || rawAlias === 'ORGANIZATION') continue;
      const alias = rawAlias.toLowerCase();
      const apiKey = (
        env[`ONESIGNAL_${rawAlias}_REST_API_KEY`] ||
        env[`ONESIGNAL_${rawAlias}_API_KEY`] ||
        ''
      ).trim();
      if (apiKey) {
        this.apps.set(alias, {
          key: alias,
          name: rawAlias
            .split('_')
            .map((p) => p.charAt(0) + p.slice(1).toLowerCase())
            .join(' '),
          appId: envVal.trim(),
          restApiKey: apiKey,
          source: 'env',
        });
        if (!this.currentAppKey) this.currentAppKey = alias;
      }
    }

    // 2. Default ONESIGNAL_APP_ID + ONESIGNAL_(REST_)?API_KEY
    const defaultAppId = (env.ONESIGNAL_APP_ID || '').trim();
    const defaultApiKey = (env.ONESIGNAL_REST_API_KEY || env.ONESIGNAL_API_KEY || '').trim();
    if (defaultAppId && defaultApiKey) {
      const defaultKey = this.apps.has('default') ? 'default_env' : 'default';
      this.apps.set(defaultKey, {
        key: defaultKey,
        name: 'Default App',
        appId: defaultAppId,
        restApiKey: defaultApiKey,
        source: 'env',
      });
      if (!this.currentAppKey) this.currentAppKey = defaultKey;
    }

    // 3. Load persisted vault.json (overrides or supplements env)
    if (existsSync(this.vaultPath)) {
      try {
        const raw = JSON.parse(readFileSync(this.vaultPath, 'utf8')) as Partial<VaultDiskFormat>;
        if (raw.orgApiKey?.trim()) {
          this.orgApiKey = raw.orgApiKey.trim();
        }
        if (raw.apps && typeof raw.apps === 'object') {
          for (const [key, entry] of Object.entries(raw.apps)) {
            if (entry?.appId && entry?.restApiKey) {
              this.apps.set(key, {
                key,
                name: entry.name || key,
                appId: entry.appId.trim(),
                restApiKey: entry.restApiKey.trim(),
                source: 'vault',
              });
            }
          }
        }
        if (raw.currentAppKey && this.apps.has(raw.currentAppKey)) {
          this.currentAppKey = raw.currentAppKey;
        }
      } catch {
        // Ignore corrupt vault file rather than crashing startup; log to stderr
        console.error(`[onesignal-mcp] Failed to parse vault file at ${this.vaultPath}`);
      }
    }

    if (!this.currentAppKey && this.apps.size > 0) {
      this.currentAppKey = this.apps.keys().next().value ?? null;
    }
  }

  private persist(): void {
    const vaultApps: VaultDiskFormat['apps'] = {};
    for (const [key, profile] of this.apps.entries()) {
      if (profile.source === 'vault') {
        vaultApps[key] = {
          name: profile.name,
          appId: profile.appId,
          restApiKey: profile.restApiKey,
        };
      }
    }
    const payload: VaultDiskFormat = {
      version: 1,
      currentAppKey: this.currentAppKey,
      ...(this.orgApiKey ? { orgApiKey: this.orgApiKey } : {}),
      apps: vaultApps,
    };
    const tmpPath = `${this.vaultPath}.tmp`;
    writeFileSync(tmpPath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
    renameSync(tmpPath, this.vaultPath);
    try {
      chmodSync(this.vaultPath, 0o600);
    } catch {
      // Windows NTFS ignores POSIX mode; safe to ignore
    }
  }

  public listPublicApps(): PublicAppProfile[] {
    return Array.from(this.apps.values()).map((a) => ({
      key: a.key,
      name: a.name,
      appId: a.appId,
      hasRestKey: Boolean(a.restApiKey),
      maskedRestKey: redactSecret(a.restApiKey),
      source: a.source,
      isCurrent: a.key === this.currentAppKey,
    }));
  }

  public getCurrentAppKey(): string | null {
    return this.currentAppKey;
  }

  public resolveApp(appKey?: string): StoredAppProfile | null {
    const key = appKey?.trim() || this.currentAppKey;
    if (!key) return null;
    return this.apps.get(key) ?? null;
  }

  public switchApp(appKey: string): PublicAppProfile {
    if (!this.apps.has(appKey)) {
      throw new Error(`Unknown app key "${appKey}". Configured apps: ${Array.from(this.apps.keys()).join(', ') || 'none'}`);
    }
    this.currentAppKey = appKey;
    this.persist();
    return this.listPublicApps().find((a) => a.key === appKey)!;
  }

  public upsertVaultApp(input: { key: string; name: string; appId: string; restApiKey: string; setCurrent?: boolean }): PublicAppProfile {
    const key = input.key.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    if (!key) throw new Error('App key must contain alphanumeric characters.');
    const existing = this.apps.get(key);
    const restApiKey = input.restApiKey.trim() || existing?.restApiKey || '';
    if (!restApiKey) throw new Error('REST API Key is required.');
    this.apps.set(key, {
      key,
      name: input.name.trim() || key,
      appId: input.appId.trim(),
      restApiKey,
      source: 'vault',
    });
    if (input.setCurrent !== false || !this.currentAppKey) {
      this.currentAppKey = key;
    }
    this.persist();
    return this.listPublicApps().find((a) => a.key === key)!;
  }

  public removeApp(appKey: string): boolean {
    const existed = this.apps.delete(appKey);
    if (!existed) return false;
    if (this.currentAppKey === appKey) {
      this.currentAppKey = this.apps.keys().next().value ?? null;
    }
    this.persist();
    return true;
  }

  public setOrgApiKey(orgApiKey: string): void {
    this.orgApiKey = orgApiKey.trim();
    this.persist();
  }

  public getOrgApiKey(): string {
    return this.orgApiKey;
  }

  public getOrgKeyStatus(): { configured: boolean; maskedKey: string } {
    return {
      configured: Boolean(this.orgApiKey),
      maskedKey: redactSecret(this.orgApiKey),
    };
  }
}
