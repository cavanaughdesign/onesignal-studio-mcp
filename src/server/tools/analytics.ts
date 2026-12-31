/**
 * Analytics, Email Deliverability (new in v5.23), and Durable CSV Export Job Tools.
 */

import * as OneSignal from '@onesignal/node-onesignal';
import * as z from 'zod/v4';
import type { JobService } from '../services/jobs.js';
import type { OneSignalService } from '../services/onesignal.js';
import { defineTool, errResult, INLINE_STUDIO_META, okResult, type ToolDef } from './registry.js';

const appKeyField = z.string().min(1).max(64).optional();

export function buildAnalyticsTools(os: OneSignalService, jobs: JobService): ToolDef[] {
  const startSubscriptionExport = async (args: {
    appKey?: string;
    extraFields?: string[];
    lastActiveSince?: string;
    segmentName?: string;
  }) => {
    const { api, profile } = os.getAppClient(args.appKey);
    const { job, signal } = jobs.createJob('export_subscriptions', profile.key);

    // Run export asynchronously and persist result in durable JobService
    void (async () => {
      const exportSignal = AbortSignal.any([signal, AbortSignal.timeout(60_000)]);
      try {
        if (exportSignal.aborted) return;
        jobs.updateProgress(job.taskId, 35, 'Requesting OneSignal subscription CSV export...');
        const body = new OneSignal.ExportSubscriptionsRequestBody();
        if (args.extraFields) body.extra_fields = args.extraFields;
        if (args.lastActiveSince) body.last_active_since = args.lastActiveSince;
        if (args.segmentName) body.segment_name = args.segmentName;
        const res = await api.exportSubscriptions(profile.appId, body);
        if (exportSignal.aborted) return;
        jobs.completeJob(
          job.taskId,
          { csv_file_url: res.csv_file_url, appId: profile.appId },
          'CSV export URL ready'
        );
      } catch (err) {
        if (!signal.aborted) {
          jobs.failJob(job.taskId, err instanceof Error ? err.message : 'Export failed');
        }
      }
    })();

    return okResult(`Started subscription CSV export job ${job.taskId}.`, {
      job: job as unknown as Record<string, unknown>,
    });
  };

  return [
    defineTool({
      name: 'view_outcomes',
      title: 'View Conversion Outcomes',
      description: 'Fetch OneSignal outcome/conversion attribution metrics.',
      inputSchema: z.object({
        appKey: appKeyField,
        outcomeNames: z.string().min(1).describe('Comma-separated outcome names'),
        outcomeTimeRange: z.enum(['1h', '1d', '1mo']).optional(),
        outcomePlatforms: z.string().optional(),
        outcomeAttribution: z.enum(['direct', 'influenced', 'unattributed']).optional(),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      _meta: INLINE_STUDIO_META,
      async handler({ appKey, outcomeNames, outcomeTimeRange, outcomePlatforms, outcomeAttribution }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.getOutcomes(
          profile.appId,
          outcomeNames,
          undefined,
          outcomeTimeRange,
          outcomePlatforms,
          outcomeAttribution
        );
        return okResult(`Retrieved outcomes for "${outcomeNames}".`, {
          view: 'analytics',
          appKey: profile.key,
          outcomes: res as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'get_email_reputation',
      title: 'Get Email Deliverability Reputation',
      description: 'Retrieve domain/app email sender reputation windows (new in v5.23).',
      inputSchema: z.object({ appKey: appKeyField }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      _meta: INLINE_STUDIO_META,
      async handler({ appKey }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.getEmailReputation(profile.appId);
        return okResult(`Retrieved email reputation for app ${profile.name}.`, {
          view: 'analytics',
          appKey: profile.key,
          reputation: res as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'get_email_provider_metrics',
      title: 'Get Email Provider Metrics',
      description: 'Retrieve email deliverability metrics broken down by ISP/provider (new in v5.23).',
      inputSchema: z.object({
        appKey: appKeyField,
        domain: z.string().min(1).max(255).describe('Sending domain'),
        start: z.string().describe('Start ISO date/timestamp'),
        end: z.string().describe('End ISO date/timestamp'),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, domain, start, end }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.getEmailProviderMetrics(profile.appId, domain, start, end);
        return okResult(`Retrieved email provider metrics for ${domain}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'get_email_provider_timeseries',
      title: 'Get Email Provider Timeseries',
      description: 'Retrieve hourly/daily/monthly email provider deliverability timeseries (new in v5.23).',
      inputSchema: z.object({
        appKey: appKeyField,
        domain: z.string().min(1).max(255),
        start: z.string(),
        end: z.string(),
        granularity: z.enum(['hourly', 'daily', 'monthly']).default('daily'),
        providers: z.array(z.string()).max(20).optional(),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, domain, start, end, granularity, providers }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.getEmailProviderMetricsTimeseries(
          profile.appId,
          domain,
          start,
          end,
          granularity,
          providers
        );
        return okResult(`Retrieved ${granularity} email timeseries for ${domain}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'export_subscriptions',
      title: 'Export Subscriptions CSV (Durable Job)',
      description: 'Start a durable CSV export of subscriptions/players and return a job ID.',
      inputSchema: z.object({
        appKey: appKeyField,
        extraFields: z.array(z.string()).max(20).optional(),
        lastActiveSince: z.string().optional(),
        segmentName: z.string().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler(args) {
        return startSubscriptionExport(args);
      },
    }),

    defineTool({
      name: 'export_players_csv',
      title: 'Export Players CSV (Legacy Alias)',
      description: '[Alias for export_subscriptions] Start a durable CSV export of subscriptions/players.',
      inputSchema: z.object({
        appKey: appKeyField,
        extraFields: z.array(z.string()).max(20).optional(),
        lastActiveSince: z.string().optional(),
        segmentName: z.string().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler(args) {
        return startSubscriptionExport(args);
      },
    }),

    defineTool({
      name: 'export_notification_events',
      title: 'Export Notification Events CSV (Durable Job)',
      description: 'Start a durable CSV export of delivery/click events for a notification.',
      inputSchema: z.object({
        appKey: appKeyField,
        notificationId: z.string().min(1).max(128),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appKey, notificationId }) {
        const { api, profile } = os.getAppClient(appKey);
        const { job, signal } = jobs.createJob('export_events', profile.key);

        void (async () => {
          try {
            if (signal.aborted) return;
            jobs.updateProgress(job.taskId, 35, `Exporting events for ${notificationId}...`);
            const res = await api.exportEvents(notificationId, profile.appId);
            if (signal.aborted) return;
            jobs.completeJob(job.taskId, { csv_file_url: res.csv_file_url, notificationId }, 'Events CSV ready');
          } catch (err) {
            if (!signal.aborted) {
              jobs.failJob(job.taskId, err instanceof Error ? err.message : 'Events export failed');
            }
          }
        })();

        return okResult(`Started notification events export job ${job.taskId}.`, {
          job: job as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'list_jobs',
      title: 'List Export & Batch Jobs',
      description: 'List durable export and batch jobs.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler() {
        const list = jobs.listJobs();
        return okResult(`Found ${list.length} durable job(s).`, { jobs: list as unknown as Record<string, unknown>[] });
      },
    }),

    defineTool({
      name: 'get_job',
      title: 'Get Durable Job Status',
      description: 'Get status, progress, and output URL for a durable export/batch job.',
      inputSchema: z.object({ taskId: z.string().min(1).max(128) }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler({ taskId }) {
        const job = jobs.getJob(taskId);
        if (!job) return errResult(`Job ${taskId} not found.`);
        return okResult(`Job ${taskId}: ${job.status} (${job.statusMessage ?? ''})`, {
          job: job as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'cancel_job',
      title: 'Cancel Durable Job',
      description: 'Cancel an in-progress durable export/batch job.',
      inputSchema: z.object({ taskId: z.string().min(1).max(128) }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler({ taskId }) {
        const job = jobs.cancelJob(taskId);
        if (!job) return errResult(`Job ${taskId} not found.`);
        return okResult(`Job ${taskId} status: ${job.status}.`, { job: job as unknown as Record<string, unknown> });
      },
    }),
  ];
}
