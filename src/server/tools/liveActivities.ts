/**
 * iOS Live Activities Tools.
 */

import * as OneSignal from '@onesignal/node-onesignal';
import * as z from 'zod/v4';
import type { OneSignalService } from '../services/onesignal.js';
import { defineTool, okResult, type ToolDef } from './registry.js';

const appKeyField = z.string().min(1).max(64).optional();

export function buildLiveActivityTools(os: OneSignalService): ToolDef[] {
  return [
    defineTool({
      name: 'start_live_activity',
      title: 'Start iOS Live Activity',
      description: 'Start a new iOS Live Activity push-to-start notification.',
      inputSchema: z.object({
        appKey: appKeyField,
        activityType: z.string().min(1).max(128).describe('Swift ActivityAttributes type name'),
        activityId: z.string().min(1).max(128),
        eventAttributes: z.record(z.string(), z.unknown()),
        eventUpdates: z.record(z.string(), z.unknown()),
        name: z.string().min(1).max(128),
        contents: z.record(z.string(), z.string()),
        headings: z.record(z.string(), z.string()),
        includeAliases: z.record(z.string(), z.array(z.string())).optional(),
        includeSubscriptionIds: z.array(z.string()).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler(args) {
        const { api, profile } = os.getAppClient(args.appKey);
        const req = new OneSignal.StartLiveActivityRequest();
        req.activity_id = args.activityId;
        req.event = 'start';
        req.event_attributes = args.eventAttributes;
        req.event_updates = args.eventUpdates;
        req.name = args.name;
        req.contents = args.contents;
        req.headings = args.headings;
        if (args.includeAliases) req.include_aliases = args.includeAliases;
        if (args.includeSubscriptionIds) req.include_subscription_ids = args.includeSubscriptionIds;
        const res = await api.startLiveActivity(profile.appId, args.activityType, req);
        return okResult(`Started Live Activity "${args.activityId}".`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'update_live_activity',
      title: 'Update iOS Live Activity',
      description: 'Send a live state update to an active iOS Live Activity.',
      inputSchema: z.object({
        appKey: appKeyField,
        activityId: z.string().min(1).max(128),
        name: z.string().min(1).max(128),
        eventUpdates: z.record(z.string(), z.unknown()),
        contents: z.record(z.string(), z.string()).optional(),
        headings: z.record(z.string(), z.string()).optional(),
        dismissalDate: z.number().int().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler(args) {
        const { api, profile } = os.getAppClient(args.appKey);
        const req = new OneSignal.UpdateLiveActivityRequest();
        req.name = args.name;
        req.event = 'update';
        req.event_updates = args.eventUpdates;
        if (args.contents) req.contents = args.contents;
        if (args.headings) req.headings = args.headings;
        if (args.dismissalDate !== undefined) req.dismissal_date = args.dismissalDate;
        const res = await api.updateLiveActivity(profile.appId, args.activityId, req);
        return okResult(`Updated Live Activity "${args.activityId}".`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'end_live_activity',
      title: 'End iOS Live Activity',
      description: 'End an active iOS Live Activity.',
      inputSchema: z.object({
        appKey: appKeyField,
        activityId: z.string().min(1).max(128),
        name: z.string().min(1).max(128).default('end_live_activity'),
        eventUpdates: z.record(z.string(), z.unknown()).default({}),
        dismissalDate: z.number().int().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler(args) {
        const { api, profile } = os.getAppClient(args.appKey);
        const req = new OneSignal.UpdateLiveActivityRequest();
        req.name = args.name;
        req.event = 'end';
        req.event_updates = args.eventUpdates;
        if (args.dismissalDate !== undefined) req.dismissal_date = args.dismissalDate;
        const res = await api.updateLiveActivity(profile.appId, args.activityId, req);
        return okResult(`Ended Live Activity "${args.activityId}".`, res as unknown as Record<string, unknown>);
      },
    }),
  ];
}
