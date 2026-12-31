/**
 * OneSignal Studio MCP App Surface:
 *   - ui://onesignal/studio.html resource (MIME text/html;profile=mcp-app)
 *   - open_onesignal_studio entrypoint tool (aux_pane + global)
 *   - visibility: ["app"] UI-only helper tools (vault credentials, bootstrap, handoff)
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { McpServer } from '@modelcontextprotocol/server';
import { registerAppResource, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import * as z from 'zod/v4';
import type { ServerRuntimeConfig } from '../config/env.js';
import type { HandoffStore } from '../services/handoff.js';
import type { JobService } from '../services/jobs.js';
import type { LocalStudioStore } from '../services/localStore.js';
import type { OneSignalService } from '../services/onesignal.js';
import { APP_ONLY_META, defineTool, errResult, okResult, STUDIO_APP_URI, type ToolDef } from './registry.js';

const FALLBACK_STUDIO_HTML = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>OneSignal Studio</title></head>
<body style="font-family:system-ui,sans-serif;padding:24px;background:#111827;color:#f9fafb">
  <h2 style="color:#E54B4D">OneSignal Studio UI not built yet</h2>
  <p>Run <code>npm run build:ui</code> to build the single-file Studio bundle.</p>
</body>
</html>`;

let cachedStudioHtml: string | null = null;

export function loadStudioHtml(config: ServerRuntimeConfig): string {
  if (!config.studioHtmlOverride && cachedStudioHtml) {
    return cachedStudioHtml;
  }

  const candidates = [
    config.studioHtmlOverride,
    join(config.packageRoot, 'dist', 'ui', 'index.html'),
    join(config.packageRoot, 'dist', 'ui', 'studio.html'),
  ].filter((p): p is string => Boolean(p));

  for (const p of candidates) {
    if (existsSync(p)) {
      try {
        const html = readFileSync(p, 'utf8');
        if (html.trim().length > 0) {
          if (!config.studioHtmlOverride) cachedStudioHtml = html;
          return html;
        }
      } catch {
        continue;
      }
    }
  }
  return FALLBACK_STUDIO_HTML;
}

export function registerStudioUiResource(server: McpServer, config: ServerRuntimeConfig): void {
  registerAppResource(
    server,
    'onesignal-studio-ui',
    STUDIO_APP_URI,
    {
      title: 'OneSignal Studio',
      description: 'Interactive multi-tabbed OneSignal MCP App UI',
      mimeType: RESOURCE_MIME_TYPE,
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: RESOURCE_MIME_TYPE,
          text: loadStudioHtml(config),
          _meta: {
            ui: {
              prefersBorder: false,
            },
          },
        },
      ],
    })
  );
}

export function buildStudioAppTools(
  os: OneSignalService,
  jobs: JobService,
  localStore: LocalStudioStore,
  handoffs: HandoffStore,
  runtimeConfig: ServerRuntimeConfig
): ToolDef[] {
  const studioTabs = z.enum([
    'overview',
    'composer',
    'messages',
    'audience',
    'templates',
    'journeys',
    'analytics',
    'tasks',
    'vault',
  ]);

  return [
    defineTool({
      name: 'open_onesignal_studio',
      title: 'OneSignal Studio',
      description:
        'Open the interactive OneSignal Studio MCP App (Command Center, Multi-Channel Composer, Audience Filter Builder, Journeys DAG, Email Deliverability, and Credential Vault). All arguments are optional; empty input opens Overview.',
      inputSchema: z.object({
        view: studioTabs.optional().describe('Initial Studio tab to display (default: overview)'),
        appKey: z.string().min(1).max(64).optional().describe('Optional app alias to switch to on open'),
        entityId: z.string().max(128).optional().describe('Optional message/journey/template ID to focus'),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: {
        ui: { resourceUri: STUDIO_APP_URI },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'OneSignal Studio', hideFloatingComposer: true },
            { type: 'global', title: 'OneSignal Studio' },
          ],
        },
      },
      async handler({ view, appKey, entityId }) {
        if (appKey) {
          try {
            os.vault.switchApp(appKey);
          } catch {
            // Keep current app if optional switch target isn't configured
          }
        }
        const apps = os.vault.listPublicApps();
        const org = os.vault.getOrgKeyStatus();
        const activeView = view ?? (apps.length === 0 ? 'vault' : 'overview');
        return okResult(
          `Opened OneSignal Studio (${activeView}) with ${apps.length} configured app(s).`,
          {
            view: activeView,
            entityId: entityId ?? null,
            currentAppKey: os.vault.getCurrentAppKey(),
            apps: apps as unknown as Record<string, unknown>[],
            orgKeyConfigured: org.configured,
            maskedOrgKey: org.maskedKey,
            standaloneUrl: `http://127.0.0.1:${runtimeConfig.standalonePort}/mcp-app.html`,
            jobsCount: jobs.listJobs().length,
          }
        );
      },
    }),

    // ── App-only UI tools (hidden from model, callable by UI iframe) ──────────
    defineTool({
      name: 'app_bootstrap_studio',
      title: 'Bootstrap Studio State',
      description: 'App-only: fetch current vault profiles, active app, jobs, and standalone URL.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: APP_ONLY_META,
      async handler() {
        const apps = os.vault.listPublicApps();
        const org = os.vault.getOrgKeyStatus();
        return okResult('Studio bootstrapped.', {
          currentAppKey: os.vault.getCurrentAppKey(),
          apps: apps as unknown as Record<string, unknown>[],
          orgKeyConfigured: org.configured,
          maskedOrgKey: org.maskedKey,
          standaloneUrl: `http://127.0.0.1:${runtimeConfig.standalonePort}/mcp-app.html`,
          jobs: jobs.listJobs() as unknown as Record<string, unknown>[],
          drafts: localStore.listDrafts() as unknown as Record<string, unknown>[],
          segmentPresets: localStore.listSegmentPresets() as unknown as Record<string, unknown>[],
          activityLog: localStore.listActivity(30) as unknown as Record<string, unknown>[],
          campaignTasks: localStore.listTasks() as unknown as Record<string, unknown>[],
        });
      },
    }),

    defineTool({
      name: 'app_save_vault_credentials',
      title: 'Save Vault Credentials',
      description: 'App-only: save or update OneSignal App ID, REST API Key, or Organization API Key in server vault.',
      inputSchema: z.object({
        key: z.string().min(1).max(64).optional(),
        name: z.string().min(1).max(100).optional(),
        appId: z.string().min(1).max(128).optional(),
        restApiKey: z.string().max(512).optional(),
        orgApiKey: z.string().max(512).optional(),
        setCurrent: z.boolean().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      _meta: APP_ONLY_META,
      async handler({ key, name, appId, restApiKey, orgApiKey, setCurrent }) {
        if (orgApiKey !== undefined && orgApiKey.trim().length > 0) {
          os.vault.setOrgApiKey(orgApiKey);
        }
        let savedProfile = null;
        if (key && appId) {
          savedProfile = os.vault.upsertVaultApp({
            key,
            name: name || key,
            appId,
            restApiKey: restApiKey || '',
            setCurrent,
          });
        }
        const org = os.vault.getOrgKeyStatus();
        return okResult('Credentials saved to server vault.', {
          savedProfile: savedProfile as unknown as Record<string, unknown> | null,
          apps: os.vault.listPublicApps() as unknown as Record<string, unknown>[],
          currentAppKey: os.vault.getCurrentAppKey(),
          orgKeyConfigured: org.configured,
          maskedOrgKey: org.maskedKey,
        });
      },
    }),

    defineTool({
      name: 'app_test_connection',
      title: 'Test App Connection',
      description: 'App-only: verify OneSignal REST API connectivity for an app profile.',
      inputSchema: z.object({
        appKey: z.string().min(1).max(64).optional(),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      _meta: APP_ONLY_META,
      async handler({ appKey }) {
        const res = await os.testAppConnection(appKey);
        if (!res.ok) return errResult(res.message || 'Connection test failed', res);
        return okResult(res.message || 'Connected', res);
      },
    }),

    defineTool({
      name: 'app_create_handoff',
      title: 'Create Standalone Handoff Token',
      description: 'App-only: issue a short-lived single-use opaque handoff token for popping out to standalone browser.',
      inputSchema: z.object({
        view: studioTabs.optional(),
        appKey: z.string().max(64).optional(),
        entityId: z.string().max(128).optional(),
        draft: z.record(z.string(), z.unknown()).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      _meta: APP_ONLY_META,
      async handler({ view, appKey, entityId, draft }) {
        const { token, expiresAt } = handoffs.create({ view, appKey, entityId, draft });
        return okResult('Handoff token created.', {
          token,
          expiresAt,
          url: `http://127.0.0.1:${runtimeConfig.standalonePort}/mcp-app.html?handoff=${encodeURIComponent(token)}`,
        });
      },
    }),
  ];
}
