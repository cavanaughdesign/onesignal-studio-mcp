/**
 * Segment Management Tools (view, get detail, create, update, delete).
 */

import * as OneSignal from '@onesignal/node-onesignal';
import * as z from 'zod/v4';
import { checkActionConfirmation } from '../services/confirmation.js';
import type { OneSignalService } from '../services/onesignal.js';
import { defineTool, errResult, okResult, type ToolDef } from './registry.js';

const appKeyField = z.string().min(1).max(64).optional();

export function buildSegmentTools(os: OneSignalService): ToolDef[] {
  return [
    defineTool({
      name: 'view_segments',
      title: 'List Segments',
      description: 'List user segments for the active OneSignal app.',
      inputSchema: z.object({
        appKey: appKeyField,
        offset: z.number().int().min(0).default(0),
        limit: z.number().int().min(1).max(300).default(50),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, offset, limit }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.getSegments(profile.appId, offset, limit);
        return okResult(`Found ${res.segments?.length ?? 0} segment(s).`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'get_segment',
      title: 'Get Segment Details',
      description: 'Get details and filter expressions for a specific segment (new in v5.23).',
      inputSchema: z.object({
        appKey: appKeyField,
        segmentId: z.string().min(1).max(128),
        includeDetail: z.boolean().default(true),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, segmentId, includeDetail }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.getSegment(profile.appId, segmentId, includeDetail);
        return okResult(`Loaded segment "${res.payload?.name ?? segmentId}".`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'create_segment',
      title: 'Create Segment',
      description: 'Create a new user segment with OneSignal filter expressions.',
      inputSchema: z.object({
        appKey: appKeyField,
        name: z.string().min(1).max(128).describe('Segment name'),
        filters: z.array(z.record(z.string(), z.unknown())).min(1).max(50).describe('OneSignal FilterExpression array'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appKey, name, filters }) {
        const { api, profile } = os.getAppClient(appKey);
        const seg = new OneSignal.Segment();
        seg.name = name;
        seg.filters = filters as unknown as OneSignal.FilterExpression[];
        const res = await api.createSegment(profile.appId, seg);
        return okResult(`Created segment "${name}" (${res.id ?? 'ok'}).`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'update_segment',
      title: 'Update Segment',
      description: 'Update an existing segment name or filter expressions (new in v5.23).',
      inputSchema: z.object({
        appKey: appKeyField,
        segmentId: z.string().min(1).max(128),
        name: z.string().min(1).max(128).optional(),
        filters: z.array(z.record(z.string(), z.unknown())).max(50).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, segmentId, name, filters }) {
        const { api, profile } = os.getAppClient(appKey);
        const req = new OneSignal.UpdateSegmentRequest();
        if (name) req.name = name;
        if (filters) req.filters = filters as unknown as OneSignal.FilterExpression[];
        const res = await api.updateSegment(profile.appId, segmentId, req);
        return okResult(`Updated segment ${segmentId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'delete_segment',
      title: 'Delete Segment',
      description: 'Delete a segment (requires confirmation).',
      inputSchema: z.object({
        appKey: appKeyField,
        segmentId: z.string().min(1).max(128),
        confirmationToken: z.string().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, segmentId, confirmationToken }, extra) {
        const { api, profile } = os.getAppClient(appKey);
        const check = await checkActionConfirmation({
          action: 'delete_segment',
          summary: `Delete segment "${segmentId}" from app "${profile.name}".`,
          target: { appId: profile.appId, segmentId },
          confirmationToken,
          extra,
        });
        if (!check.proceed) {
          if (check.elicitResult) return check.elicitResult;
          if (check.declinedReason) return errResult(check.declinedReason);
          return okResult('Confirmation required to delete segment.', check.fallbackPreview!);
        }
        const res = await api.deleteSegment(profile.appId, segmentId);
        return okResult(`Deleted segment ${segmentId}.`, res as unknown as Record<string, unknown>);
      },
    }),
  ];
}
