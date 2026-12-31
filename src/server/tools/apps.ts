/**
 * App Registry, Organization Apps, API Keys, and Audit Logs tools.
 * Note: Raw API keys are NEVER accepted in model-visible tool arguments.
 */

import * as OneSignal from '@onesignal/node-onesignal';
import * as z from 'zod/v4';
import { checkActionConfirmation } from '../services/confirmation.js';
import type { OneSignalService } from '../services/onesignal.js';
import { defineTool, errResult, okResult, type ToolDef } from './registry.js';

const appKeyField = z.string().min(1).max(64).optional().describe('Optional configured app alias (defaults to current active app)');

export function buildAppTools(os: OneSignalService): ToolDef[] {
  return [
    defineTool({
      name: 'list_apps',
      title: 'List Configured Apps',
      description: 'List all locally configured OneSignal app profiles (non-secret metadata and masked key fingerprints).',
      inputSchema: z.object({}),
      outputSchema: z.object({
        currentAppKey: z.string().nullable(),
        orgKeyConfigured: z.boolean(),
        apps: z.array(z.record(z.string(), z.unknown())),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler() {
        const apps = os.vault.listPublicApps();
        const org = os.vault.getOrgKeyStatus();
        return okResult(
          `Configured apps (${apps.length}): ${apps.map((a) => `${a.key}${a.isCurrent ? ' [active]' : ''}`).join(', ') || 'none'}. Org key: ${org.configured ? 'configured' : 'not set'}.`,
          {
            currentAppKey: os.vault.getCurrentAppKey(),
            orgKeyConfigured: org.configured,
            apps: apps as unknown as Record<string, unknown>[],
          }
        );
      },
    }),

    defineTool({
      name: 'switch_app',
      title: 'Switch Active App',
      description: 'Switch the active OneSignal app profile used for subsequent requests.',
      inputSchema: z.object({
        appKey: z.string().min(1).max(64).describe('Configured app alias key from list_apps'),
      }),
      outputSchema: z.object({
        switchedTo: z.record(z.string(), z.unknown()),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler({ appKey }) {
        const switchedTo = os.vault.switchApp(appKey);
        return okResult(`Switched active OneSignal app to "${switchedTo.name}" (${switchedTo.appId}).`, {
          switchedTo: switchedTo as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'remove_app',
      title: 'Remove Local App Profile',
      description: 'Remove a locally stored app profile from the credential vault.',
      inputSchema: z.object({
        appKey: z.string().min(1).max(64).describe('Configured app alias key to remove'),
        confirmationToken: z.string().optional().describe('Confirmation token from preview step'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      async handler({ appKey, confirmationToken }, extra) {
        const check = await checkActionConfirmation({
          action: 'remove_app',
          summary: `Remove local app profile "${appKey}" from the credential vault.`,
          target: { appKey },
          confirmationToken,
          extra,
        });
        if (!check.proceed) {
          if (check.elicitResult) return check.elicitResult;
          if (check.declinedReason) return errResult(check.declinedReason);
          return okResult('Confirmation required to remove local app profile.', check.fallbackPreview!);
        }
        const removed = os.vault.removeApp(appKey);
        if (!removed) return errResult(`App profile "${appKey}" was not found.`);
        return okResult(`Removed app profile "${appKey}".`, { removed: true, appKey });
      },
    }),

    defineTool({
      name: 'view_app_details',
      title: 'View OneSignal App Details',
      description: 'Fetch full configuration details for a OneSignal app (requires Organization API Key).',
      inputSchema: z.object({
        appId: z.string().min(1).max(128).optional().describe('OneSignal App ID (defaults to current app)'),
        appKey: appKeyField,
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appId, appKey }) {
        const targetId = appId || os.requireApp(appKey).appId;
        const orgApi = os.getOrgClient();
        const app = await orgApi.getApp(targetId);
        return okResult(`App "${app.name ?? targetId}" (${app.id ?? targetId})`, { app: app as unknown as Record<string, unknown> });
      },
    }),

    defineTool({
      name: 'view_apps',
      title: 'List Organization Apps',
      description: 'List all OneSignal applications in your organization (requires Organization API Key).',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler() {
        const orgApi = os.getOrgClient();
        const apps = await orgApi.getApps();
        return okResult(`Found ${apps.length} organization app(s).`, { apps: apps as unknown as Record<string, unknown>[] });
      },
    }),

    defineTool({
      name: 'create_app',
      title: 'Create OneSignal App',
      description: 'Create a new OneSignal application in your organization (requires Organization API Key).',
      inputSchema: z.object({
        name: z.string().min(1).max(128).describe('Display name for the new OneSignal app'),
        organizationId: z.string().min(1).max(128).optional().describe('Organization ID'),
        apnsEnv: z.enum(['sandbox', 'production']).optional().describe('iOS APNs environment'),
        siteName: z.string().max(128).optional().describe('Web push site name'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ name, organizationId, apnsEnv, siteName }) {
        const orgApi = os.getOrgClient();
        const app = new OneSignal.App();
        app.name = name;
        if (organizationId) app.organization_id = organizationId;
        if (apnsEnv) app.apns_env = apnsEnv;
        if (siteName) app.site_name = siteName;
        const created = await orgApi.createApp(app);
        return okResult(`Created OneSignal app "${created.name}" (${created.id}).`, {
          app: created as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'update_app',
      title: 'Update OneSignal App',
      description: 'Update settings on an existing OneSignal application (requires Organization API Key).',
      inputSchema: z.object({
        appId: z.string().min(1).max(128).describe('OneSignal App ID to update'),
        name: z.string().min(1).max(128).optional().describe('New app name'),
        apnsEnv: z.enum(['sandbox', 'production']).optional(),
        siteName: z.string().max(128).optional(),
        chromeWebOrigin: z.string().url().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appId, name, apnsEnv, siteName, chromeWebOrigin }) {
        const orgApi = os.getOrgClient();
        const app = new OneSignal.App();
        if (name) app.name = name;
        if (apnsEnv) app.apns_env = apnsEnv;
        if (siteName) app.site_name = siteName;
        if (chromeWebOrigin) app.chrome_web_origin = chromeWebOrigin;
        const updated = await orgApi.updateApp(appId, app);
        return okResult(`Updated app ${appId}.`, { app: updated as unknown as Record<string, unknown> });
      },
    }),

    defineTool({
      name: 'view_app_api_keys',
      title: 'View App API Keys',
      description: 'List API key tokens for an app (requires Organization API Key).',
      inputSchema: z.object({
        appId: z.string().min(1).max(128).optional().describe('OneSignal App ID (defaults to current app)'),
        appKey: appKeyField,
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appId, appKey }) {
        const targetId = appId || os.requireApp(appKey).appId;
        const orgApi = os.getOrgClient();
        const res = await orgApi.viewApiKeys(targetId);
        return okResult(`Listed API keys for app ${targetId}.`, {
          tokens: (res.tokens ?? []) as unknown as Record<string, unknown>[],
        });
      },
    }),

    defineTool({
      name: 'create_app_api_key',
      title: 'Create App API Key',
      description: 'Create a new scoped API key token for an app (requires Organization API Key).',
      inputSchema: z.object({
        appId: z.string().min(1).max(128).optional(),
        appKey: appKeyField,
        name: z.string().min(1).max(100).describe('Key name'),
        ipAllowlistMode: z.enum(['disabled', 'explicit']).optional().describe('IP allowlist mode'),
        ipAllowlist: z.array(z.string()).max(50).optional().describe('Allowed IP addresses'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appId, appKey, name, ipAllowlistMode, ipAllowlist }) {
        const targetId = appId || os.requireApp(appKey).appId;
        const orgApi = os.getOrgClient();
        const req = new OneSignal.CreateApiKeyRequest();
        req.name = name;
        if (ipAllowlistMode) req.ip_allowlist_mode = ipAllowlistMode;
        if (ipAllowlist) req.ip_allowlist = ipAllowlist;
        const created = await orgApi.createApiKey(targetId, req);
        return okResult(
          `Created API key "${name}" (${created.token_id ?? 'ok'}). Store the returned token securely; it will not be shown again.`,
          { tokenId: created.token_id, formattedToken: created.formatted_token }
        );
      },
    }),

    defineTool({
      name: 'update_app_api_key',
      title: 'Update App API Key',
      description: 'Update the name or scopes of an existing app API key (requires Organization API Key).',
      inputSchema: z.object({
        appId: z.string().min(1).max(128).optional(),
        appKey: appKeyField,
        tokenId: z.string().min(1).max(128).describe('API Key token ID'),
        name: z.string().min(1).max(100).optional(),
        ipAllowlistMode: z.enum(['disabled', 'explicit']).optional(),
        ipAllowlist: z.array(z.string()).max(50).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appId, appKey, tokenId, name, ipAllowlistMode, ipAllowlist }) {
        const targetId = appId || os.requireApp(appKey).appId;
        const orgApi = os.getOrgClient();
        const req = new OneSignal.UpdateApiKeyRequest();
        if (name) req.name = name;
        if (ipAllowlistMode) req.ip_allowlist_mode = ipAllowlistMode;
        if (ipAllowlist) req.ip_allowlist = ipAllowlist;
        const res = await orgApi.updateApiKey(targetId, tokenId, req);
        return okResult(`Updated API key ${tokenId}.`, { result: res as Record<string, unknown> });
      },
    }),

    defineTool({
      name: 'rotate_app_api_key',
      title: 'Rotate App API Key',
      description: 'Rotate an app API key, immediately invalidating the previous secret (requires confirmation).',
      inputSchema: z.object({
        appId: z.string().min(1).max(128).optional(),
        appKey: appKeyField,
        tokenId: z.string().min(1).max(128).describe('API Key token ID to rotate'),
        confirmationToken: z.string().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
      async handler({ appId, appKey, tokenId, confirmationToken }, extra) {
        const targetId = appId || os.requireApp(appKey).appId;
        const check = await checkActionConfirmation({
          action: 'rotate_app_api_key',
          summary: `Rotate API key "${tokenId}" on app "${targetId}". Existing integrations using the old secret will stop working immediately.`,
          target: { appId: targetId, tokenId },
          confirmationToken,
          extra,
        });
        if (!check.proceed) {
          if (check.elicitResult) return check.elicitResult;
          if (check.declinedReason) return errResult(check.declinedReason);
          return okResult('Confirmation required before rotating API key.', check.fallbackPreview!);
        }
        const orgApi = os.getOrgClient();
        const res = await orgApi.rotateApiKey(targetId, tokenId);
        return okResult(`Rotated API key ${tokenId}.`, {
          tokenId: res.token_id,
          formattedToken: res.formatted_token,
        });
      },
    }),

    defineTool({
      name: 'delete_app_api_key',
      title: 'Delete App API Key',
      description: 'Permanently delete an app API key (requires confirmation).',
      inputSchema: z.object({
        appId: z.string().min(1).max(128).optional(),
        appKey: appKeyField,
        tokenId: z.string().min(1).max(128).describe('API Key token ID to delete'),
        confirmationToken: z.string().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      async handler({ appId, appKey, tokenId, confirmationToken }, extra) {
        const targetId = appId || os.requireApp(appKey).appId;
        const check = await checkActionConfirmation({
          action: 'delete_app_api_key',
          summary: `Permanently delete API key "${tokenId}" from app "${targetId}".`,
          target: { appId: targetId, tokenId },
          confirmationToken,
          extra,
        });
        if (!check.proceed) {
          if (check.elicitResult) return check.elicitResult;
          if (check.declinedReason) return errResult(check.declinedReason);
          return okResult('Confirmation required before deleting API key.', check.fallbackPreview!);
        }
        const orgApi = os.getOrgClient();
        const res = await orgApi.deleteApiKey(targetId, tokenId);
        return okResult(`Deleted API key ${tokenId}.`, { deleted: true, result: res as Record<string, unknown> });
      },
    }),

    defineTool({
      name: 'list_audit_logs',
      title: 'List Organization Audit Logs',
      description: 'Query OneSignal organization security & activity audit logs (new in v5.23).',
      inputSchema: z.object({
        organizationId: z.string().min(1).max(128).describe('OneSignal Organization ID'),
        startTime: z.string().optional().describe('ISO-8601 start timestamp'),
        endTime: z.string().optional().describe('ISO-8601 end timestamp'),
        cursor: z.string().optional().describe('Pagination cursor'),
        limit: z.number().int().min(1).max(100).default(25).describe('Max events to return'),
        actions: z.array(z.string()).max(20).optional().describe('Filter by audit action types'),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ organizationId, startTime, endTime, cursor, limit, actions }) {
        const orgApi = os.getOrgClient();
        const res = await orgApi.listAuditLogs(
          organizationId,
          startTime,
          endTime,
          cursor,
          limit,
          undefined,
          actions
        );
        return okResult(`Retrieved ${(res as any).events?.length ?? 0} audit log event(s).`, res as unknown as Record<string, unknown>);
      },
    }),
  ];
}
