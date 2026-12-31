/**
 * In-App Messages Tools (new in v5.23).
 */

import * as OneSignal from '@onesignal/node-onesignal';
import * as z from 'zod/v4';
import { checkActionConfirmation } from '../services/confirmation.js';
import type { OneSignalService } from '../services/onesignal.js';
import { defineTool, errResult, okResult, type ToolDef } from './registry.js';

const appKeyField = z.string().min(1).max(64).optional();

export function buildInAppMessageTools(os: OneSignalService): ToolDef[] {
  return [
    defineTool({
      name: 'list_in_app_messages',
      title: 'List In-App Messages',
      description: 'List In-App Messages configured for the active OneSignal app.',
      inputSchema: z.object({
        appKey: appKeyField,
        limit: z.number().int().min(1).max(50).default(25),
        offset: z.number().int().min(0).default(0),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, limit, offset }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.viewInAppMessages(profile.appId, limit, offset);
        const list = res.payload?.items ?? [];
        return okResult(`Found ${list.length} in-app message(s).`, {
          in_app_messages: list as unknown as Record<string, unknown>[],
          ...(res as unknown as Record<string, unknown>),
        });
      },
    }),

    defineTool({
      name: 'get_in_app_message',
      title: 'Get In-App Message',
      description: 'Get full details of a specific In-App Message.',
      inputSchema: z.object({
        appKey: appKeyField,
        inAppMessageId: z.string().min(1).max(128),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, inAppMessageId }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.viewInAppMessage(profile.appId, inAppMessageId);
        return okResult(`Retrieved in-app message ${inAppMessageId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'create_in_app_message',
      title: 'Create In-App Message',
      description: 'Create a new In-App Message in OneSignal.',
      inputSchema: z.object({
        appKey: appKeyField,
        payload: z.record(z.string(), z.unknown()).describe('CreateInAppMessageRequest JSON payload'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appKey, payload }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.createInAppMessage(profile.appId, payload as unknown as OneSignal.CreateInAppMessageRequest);
        return okResult(`Created in-app message ${res.payload?.id ?? 'ok'}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'update_in_app_message',
      title: 'Update In-App Message',
      description: 'Update an existing In-App Message.',
      inputSchema: z.object({
        appKey: appKeyField,
        inAppMessageId: z.string().min(1).max(128),
        payload: z.record(z.string(), z.unknown()),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, inAppMessageId, payload }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.updateInAppMessage(
          profile.appId,
          inAppMessageId,
          payload as unknown as OneSignal.UpdateInAppMessageRequest
        );
        return okResult(`Updated in-app message ${inAppMessageId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'pause_or_resume_in_app_message',
      title: 'Pause or Resume In-App Message',
      description: 'Enable or pause an In-App Message.',
      inputSchema: z.object({
        appKey: appKeyField,
        inAppMessageId: z.string().min(1).max(128),
        enabled: z.boolean().describe('true to resume, false to pause'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, inAppMessageId, enabled }) {
        const { api, profile } = os.getAppClient(appKey);
        const req = new OneSignal.SetInAppMessageEnabledRequest();
        req.enabled = enabled;
        const res = await api.pauseOrResumeInAppMessage(profile.appId, inAppMessageId, req);
        return okResult(`In-app message ${inAppMessageId} is now ${enabled ? 'enabled' : 'paused'}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'delete_in_app_message',
      title: 'Delete In-App Message',
      description: 'Delete an In-App Message (requires confirmation).',
      inputSchema: z.object({
        appKey: appKeyField,
        inAppMessageId: z.string().min(1).max(128),
        confirmationToken: z.string().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, inAppMessageId, confirmationToken }, extra) {
        const { api, profile } = os.getAppClient(appKey);
        const check = await checkActionConfirmation({
          action: 'delete_in_app_message',
          summary: `Delete In-App Message "${inAppMessageId}" on app "${profile.name}".`,
          target: { appId: profile.appId, inAppMessageId },
          confirmationToken,
          extra,
        });
        if (!check.proceed) {
          if (check.elicitResult) return check.elicitResult;
          if (check.declinedReason) return errResult(check.declinedReason);
          return okResult('Confirmation required to delete in-app message.', check.fallbackPreview!);
        }
        const res = await api.deleteInAppMessage(profile.appId, inAppMessageId);
        return okResult(`Deleted in-app message ${inAppMessageId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'get_in_app_message_stats',
      title: 'Get In-App Message Click Stats',
      description: 'Retrieve click and page/element engagement statistics for an In-App Message.',
      inputSchema: z.object({
        appKey: appKeyField,
        inAppMessageId: z.string().min(1).max(128),
        groupBy: z.array(z.enum(['page_name', 'element_name'])).optional(),
        clickType: z.enum(['all', 'first']).optional(),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, inAppMessageId, groupBy, clickType }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.viewInAppMessageStats(profile.appId, inAppMessageId, groupBy, clickType);
        return okResult(`Retrieved stats for in-app message ${inAppMessageId}.`, res as unknown as Record<string, unknown>);
      },
    }),
  ];
}
