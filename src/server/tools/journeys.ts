/**
 * Journeys / Marketing Automation DAG Tools (new in v5.23).
 */

import type * as OneSignal from '@onesignal/node-onesignal';
import * as z from 'zod/v4';
import { checkActionConfirmation } from '../services/confirmation.js';
import type { OneSignalService } from '../services/onesignal.js';
import { defineTool, errResult, INLINE_STUDIO_META, okResult, type ToolDef } from './registry.js';

const appKeyField = z.string().min(1).max(64).optional();

export function buildJourneyTools(os: OneSignalService): ToolDef[] {
  return [
    defineTool({
      name: 'list_journeys',
      title: 'List Journeys',
      description: 'List automation Journeys for the active OneSignal app.',
      inputSchema: z.object({
        appKey: appKeyField,
        cursor: z.string().optional(),
        limit: z.number().int().min(1).max(100).default(25),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      _meta: INLINE_STUDIO_META,
      async handler({ appKey, cursor, limit }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.viewJourneys(profile.appId, cursor, limit);
        return okResult(`Loaded ${(res as any).journeys?.length ?? 0} journey(s).`, {
          view: 'journeys',
          appKey: profile.key,
          ...(res as unknown as Record<string, unknown>),
        });
      },
    }),

    defineTool({
      name: 'get_journey',
      title: 'Get Journey DAG',
      description: 'Get the full node/edge DAG definition of a OneSignal Journey.',
      inputSchema: z.object({
        appKey: appKeyField,
        journeyId: z.string().min(1).max(128),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      _meta: INLINE_STUDIO_META,
      async handler({ appKey, journeyId }) {
        const { api, profile } = os.getAppClient(appKey);
        const journey = await api.viewJourney(profile.appId, journeyId);
        return okResult(`Loaded journey "${(journey as any).name ?? journeyId}".`, {
          view: 'journeys',
          appKey: profile.key,
          entityId: journeyId,
          journey: journey as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'get_journey_schema',
      title: 'Get Journey JSON Schema',
      description: 'Fetch OneSignal Journey schema for create, duplicate, update, or update_node operations.',
      inputSchema: z.object({
        appKey: appKeyField,
        operation: z.enum(['create', 'duplicate', 'update', 'update_node']),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, operation }) {
        const { api } = os.getAppClient(appKey);
        const schema = await api.getJourneySchema(operation);
        return okResult(`Retrieved Journey schema for "${operation}".`, schema as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'create_journey',
      title: 'Create Journey',
      description: 'Create a new automation Journey.',
      inputSchema: z.object({
        appKey: appKeyField,
        payload: z.record(z.string(), z.unknown()).describe('CreateJourneyRequest payload'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appKey, payload }) {
        const { api, profile } = os.getAppClient(appKey);
        const created = await api.createJourney(profile.appId, payload as unknown as OneSignal.CreateJourneyRequest);
        return okResult(`Created journey ${(created as any).id ?? 'ok'}.`, { journey: created as unknown as Record<string, unknown> });
      },
    }),

    defineTool({
      name: 'update_journey',
      title: 'Update Journey',
      description: 'Update an existing automation Journey.',
      inputSchema: z.object({
        appKey: appKeyField,
        journeyId: z.string().min(1).max(128),
        payload: z.record(z.string(), z.unknown()),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, journeyId, payload }) {
        const { api, profile } = os.getAppClient(appKey);
        const updated = await api.updateJourney(profile.appId, journeyId, payload as unknown as OneSignal.UpdateJourneyRequest);
        return okResult(`Updated journey ${journeyId}.`, { journey: updated as unknown as Record<string, unknown> });
      },
    }),

    defineTool({
      name: 'update_journey_node',
      title: 'Update Journey Node',
      description: 'Update a single node within a Journey.',
      inputSchema: z.object({
        appKey: appKeyField,
        journeyId: z.string().min(1).max(128),
        nodeId: z.string().min(1).max(128),
        payload: z.record(z.string(), z.unknown()),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, journeyId, nodeId, payload }) {
        const { api, profile } = os.getAppClient(appKey);
        const updated = await api.updateJourneyNode(
          profile.appId,
          journeyId,
          nodeId,
          payload as unknown as OneSignal.UpdateJourneyNodeRequest
        );
        return okResult(`Updated node ${nodeId} in journey ${journeyId}.`, { journey: updated as unknown as Record<string, unknown> });
      },
    }),

    defineTool({
      name: 'duplicate_journey',
      title: 'Duplicate Journey',
      description: 'Duplicate an existing Journey with optional overrides.',
      inputSchema: z.object({
        appKey: appKeyField,
        journeyId: z.string().min(1).max(128),
        overrides: z.record(z.string(), z.unknown()).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appKey, journeyId, overrides }) {
        const { api, profile } = os.getAppClient(appKey);
        const dup = await api.duplicateJourney(
          profile.appId,
          journeyId,
          overrides as unknown as OneSignal.DuplicateJourneyRequest | undefined
        );
        return okResult(`Duplicated journey ${journeyId} -> ${(dup as any).id ?? 'ok'}.`, { journey: dup as unknown as Record<string, unknown> });
      },
    }),

    defineTool({
      name: 'delete_journey',
      title: 'Delete Journey',
      description: 'Delete a Journey (requires confirmation).',
      inputSchema: z.object({
        appKey: appKeyField,
        journeyId: z.string().min(1).max(128),
        confirmationToken: z.string().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, journeyId, confirmationToken }, extra) {
        const { api, profile } = os.getAppClient(appKey);
        const check = await checkActionConfirmation({
          action: 'delete_journey',
          summary: `Delete Journey "${journeyId}" on app "${profile.name}".`,
          target: { appId: profile.appId, journeyId },
          confirmationToken,
          extra,
        });
        if (!check.proceed) {
          if (check.elicitResult) return check.elicitResult;
          if (check.declinedReason) return errResult(check.declinedReason);
          return okResult('Confirmation required to delete journey.', check.fallbackPreview!);
        }
        const res = await api.deleteJourney(profile.appId, journeyId);
        return okResult(`Deleted journey ${journeyId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'get_journey_stats',
      title: 'Get Journey Funnel Stats',
      description: 'Retrieve entry, completion, and per-node conversion statistics for a Journey.',
      inputSchema: z.object({
        appKey: appKeyField,
        journeyId: z.string().min(1).max(128),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      _meta: INLINE_STUDIO_META,
      async handler({ appKey, journeyId }) {
        const { api, profile } = os.getAppClient(appKey);
        const stats = await api.viewJourneyStats(profile.appId, journeyId);
        return okResult(`Retrieved stats for journey ${journeyId}.`, {
          view: 'journeys',
          appKey: profile.key,
          entityId: journeyId,
          stats: stats as unknown as Record<string, unknown>,
        });
      },
    }),
  ];
}
