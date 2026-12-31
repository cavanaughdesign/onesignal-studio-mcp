/**
 * Multi-Channel Messaging Tools (Push, Email, SMS, Transactional, History, Estimation).
 * Uses @onesignal/node-onesignal v5.23 `createNotificationWithRetry` for idempotent sends
 * and `estimateNotificationRecipients` for pre-flight audience checks.
 */

import * as OneSignal from '@onesignal/node-onesignal';
import * as z from 'zod/v4';
import { checkActionConfirmation } from '../services/confirmation.js';
import type { OneSignalService } from '../services/onesignal.js';
import { defineTool, errResult, INLINE_STUDIO_META, okResult, type ToolDef } from './registry.js';

const appKeyField = z.string().min(1).max(64).optional().describe('Optional configured app alias');

export function buildMessagingTools(os: OneSignalService): ToolDef[] {
  return [
    defineTool({
      name: 'estimate_notification_recipients',
      title: 'Estimate Notification Recipients',
      description: 'Preview estimated reachable audience count for segments/filters/aliases before sending.',
      inputSchema: z.object({
        appKey: appKeyField,
        includedSegments: z.array(z.string()).max(20).optional().describe('Segment names to include'),
        excludedSegments: z.array(z.string()).max(20).optional().describe('Segment names to exclude'),
        filters: z.array(z.record(z.string(), z.unknown())).max(40).optional().describe('OneSignal filter array'),
        includeAliases: z.record(z.string(), z.array(z.string())).optional().describe('Target aliases map'),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      _meta: INLINE_STUDIO_META,
      async handler({ appKey, includedSegments, excludedSegments, filters, includeAliases }) {
        const { api, profile } = os.getAppClient(appKey);
        const req = new OneSignal.EstimateNotificationRecipientsRequest();
        req.app_id = profile.appId;
        if (includedSegments) req.included_segments = includedSegments;
        if (excludedSegments) req.excluded_segments = excludedSegments;
        if (filters) req.filters = filters as unknown as OneSignal.FilterExpression[];
        if (includeAliases) req.include_aliases = includeAliases;
        const estimate = await api.estimateNotificationRecipients(req);
        return okResult(`Estimated recipients: ${estimate.count ?? 0}.`, {
          view: 'composer',
          appKey: profile.key,
          estimate: {
            estimated_recipients: estimate.count ?? 0,
            ...(estimate as unknown as Record<string, unknown>),
          },
        });
      },
    }),

    defineTool({
      name: 'send_push_notification',
      title: 'Send Push Notification',
      description: 'Send a push notification via OneSignal with automatic idempotency key retries.',
      inputSchema: z.object({
        appKey: appKeyField,
        title: z.string().max(200).optional().describe('Notification heading (en)'),
        message: z.string().min(1).max(2000).describe('Notification body (en)'),
        segments: z.array(z.string()).max(20).optional().describe('Included segment names'),
        externalIds: z.array(z.string()).max(2000).optional().describe('Target external_id aliases'),
        subscriptionIds: z.array(z.string()).max(2000).optional().describe('Target subscription IDs'),
        url: z.string().url().optional().describe('Launch URL'),
        data: z.record(z.string(), z.unknown()).optional().describe('Custom JSON payload'),
        sendAfter: z.string().optional().describe('ISO-8601 scheduled send time'),
        idempotencyKey: z.string().max(128).optional().describe('UUID idempotency key'),
        confirmationToken: z.string().optional().describe('Confirmation token for broad segment sends'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      _meta: INLINE_STUDIO_META,
      async handler(args, extra) {
        const { api, profile } = os.getAppClient(args.appKey);
        const isBroadSegment = Boolean(args.segments?.length && !args.externalIds?.length && !args.subscriptionIds?.length);
        if (isBroadSegment) {
          const check = await checkActionConfirmation({
            action: 'send_push_notification',
            summary: `Send push "${args.title || args.message.slice(0, 40)}" to segment(s): ${args.segments!.join(', ')} on app "${profile.name}".`,
            target: { appId: profile.appId, segments: args.segments, message: args.message },
            confirmationToken: args.confirmationToken,
            extra,
          });
          if (!check.proceed) {
            if (check.elicitResult) return check.elicitResult;
            if (check.declinedReason) return errResult(check.declinedReason);
            return okResult('Confirmation required for broad segment push.', check.fallbackPreview!);
          }
        }

        const n = new OneSignal.Notification();
        n.app_id = profile.appId;
        n.target_channel = 'push';
        n.contents = { en: args.message };
        if (args.title) n.headings = { en: args.title };
        if (args.segments?.length) n.included_segments = args.segments;
        if (args.externalIds?.length) n.include_aliases = { external_id: args.externalIds };
        if (args.subscriptionIds?.length) n.include_subscription_ids = args.subscriptionIds;
        if (args.url) n.url = args.url;
        if (args.data) n.data = args.data;
        if (args.sendAfter) n.send_after = args.sendAfter;
        if (args.idempotencyKey) n.idempotency_key = args.idempotencyKey;

        const res = await api.createNotificationWithRetry(n, { maxRetries: 3, baseDelayMs: 500 });
        return okResult(
          `Push notification queued (id: ${res.response.id || 'none'}, replayed: ${res.wasReplayed}).`,
          {
            view: 'messages',
            appKey: profile.key,
            id: res.response.id,
            wasReplayed: res.wasReplayed,
            response: res.response as unknown as Record<string, unknown>,
          }
        );
      },
    }),

    defineTool({
      name: 'send_email',
      title: 'Send Email',
      description: 'Send an email message through OneSignal.',
      inputSchema: z.object({
        appKey: appKeyField,
        subject: z.string().min(1).max(300).describe('Email subject'),
        emailBody: z.string().min(1).max(100_000).describe('HTML or plain-text email body'),
        includeEmails: z.array(z.string().email()).max(2000).optional().describe('Explicit recipient email addresses'),
        segments: z.array(z.string()).max(20).optional().describe('Included segment names'),
        externalIds: z.array(z.string()).max(2000).optional().describe('Target external_id aliases'),
        templateId: z.string().optional().describe('OneSignal template UUID'),
        fromName: z.string().max(120).optional(),
        fromAddress: z.string().email().optional(),
        idempotencyKey: z.string().max(128).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler(args) {
        const { api, profile } = os.getAppClient(args.appKey);
        const n = new OneSignal.Notification();
        n.app_id = profile.appId;
        n.target_channel = 'email';
        n.email_subject = args.subject;
        n.email_body = args.emailBody;
        if (args.includeEmails?.length) n.include_email_tokens = args.includeEmails;
        if (args.segments?.length) n.included_segments = args.segments;
        if (args.externalIds?.length) n.include_aliases = { external_id: args.externalIds };
        if (args.templateId) n.template_id = args.templateId;
        if (args.fromName) n.email_from_name = args.fromName;
        if (args.fromAddress) n.email_from_address = args.fromAddress;
        if (args.idempotencyKey) n.idempotency_key = args.idempotencyKey;

        const res = await api.createNotificationWithRetry(n, { maxRetries: 3, baseDelayMs: 500 });
        return okResult(`Email queued (id: ${res.response.id || 'none'}).`, {
          id: res.response.id,
          wasReplayed: res.wasReplayed,
          response: res.response as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'send_sms',
      title: 'Send SMS / MMS',
      description: 'Send an SMS or MMS message through OneSignal.',
      inputSchema: z.object({
        appKey: appKeyField,
        message: z.string().min(1).max(1600).describe('SMS body text'),
        phoneNumbers: z.array(z.string().min(4)).max(2000).optional().describe('E.164 phone numbers'),
        segments: z.array(z.string()).max(20).optional(),
        externalIds: z.array(z.string()).max(2000).optional(),
        smsFrom: z.string().max(32).optional().describe('Sender phone number'),
        mediaUrls: z.array(z.string().url()).max(5).optional().describe('MMS media URLs'),
        idempotencyKey: z.string().max(128).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler(args) {
        const { api, profile } = os.getAppClient(args.appKey);
        const n = new OneSignal.Notification();
        n.app_id = profile.appId;
        n.target_channel = 'sms';
        n.contents = { en: args.message };
        if (args.phoneNumbers?.length) n.include_phone_numbers = args.phoneNumbers;
        if (args.segments?.length) n.included_segments = args.segments;
        if (args.externalIds?.length) n.include_aliases = { external_id: args.externalIds };
        if (args.smsFrom) n.sms_from = args.smsFrom;
        if (args.mediaUrls?.length) n.sms_media_urls = args.mediaUrls;
        if (args.idempotencyKey) n.idempotency_key = args.idempotencyKey;

        const res = await api.createNotificationWithRetry(n, { maxRetries: 3, baseDelayMs: 500 });
        return okResult(`SMS queued (id: ${res.response.id || 'none'}).`, {
          id: res.response.id,
          wasReplayed: res.wasReplayed,
          response: res.response as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'send_transactional_message',
      title: 'Send Transactional Message',
      description: 'Send an immediate transactional push/email/SMS message bypassing marketing frequency caps.',
      inputSchema: z.object({
        appKey: appKeyField,
        channel: z.enum(['push', 'email', 'sms']).describe('Delivery channel'),
        subject: z.string().max(300).optional().describe('Email subject or push title'),
        body: z.string().min(1).max(100_000).describe('Message body or email HTML'),
        externalIds: z.array(z.string()).max(2000).optional(),
        subscriptionIds: z.array(z.string()).max(2000).optional(),
        templateId: z.string().optional(),
        customData: z.record(z.string(), z.unknown()).optional(),
        idempotencyKey: z.string().max(128).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler(args) {
        const { api, profile } = os.getAppClient(args.appKey);
        const n = new OneSignal.Notification();
        n.app_id = profile.appId;
        n.target_channel = args.channel;
        if (args.channel === 'email') {
          n.email_subject = args.subject || 'Notification';
          n.email_body = args.body;
        } else {
          n.contents = { en: args.body };
          if (args.subject) n.headings = { en: args.subject };
        }
        if (args.externalIds?.length) n.include_aliases = { external_id: args.externalIds };
        if (args.subscriptionIds?.length) n.include_subscription_ids = args.subscriptionIds;
        if (args.templateId) n.template_id = args.templateId;
        if (args.customData) n.custom_data = args.customData;
        if (args.idempotencyKey) n.idempotency_key = args.idempotencyKey;

        const res = await api.createNotificationWithRetry(n, { maxRetries: 3, baseDelayMs: 500 });
        return okResult(`Transactional ${args.channel} queued (id: ${res.response.id || 'none'}).`, {
          id: res.response.id,
          wasReplayed: res.wasReplayed,
          response: res.response as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'view_messages',
      title: 'View Recent Messages',
      description: 'List recent notifications/messages sent for the active OneSignal app.',
      inputSchema: z.object({
        appKey: appKeyField,
        limit: z.number().int().min(1).max(50).default(20),
        offset: z.number().int().min(0).default(0),
        kind: z.union([z.literal(0), z.literal(1), z.literal(3)]).optional().describe('0=Dashboard, 1=API, 3=Automated'),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      _meta: INLINE_STUDIO_META,
      async handler({ appKey, limit, offset, kind }) {
        const { api, profile } = os.getAppClient(appKey);
        const slice = await api.getNotifications(profile.appId, limit, offset, kind);
        return okResult(
          `Loaded ${slice.notifications?.length ?? 0} of ${slice.total_count ?? 0} messages.`,
          {
            view: 'messages',
            appKey: profile.key,
            totalCount: slice.total_count ?? 0,
            notifications: (slice.notifications ?? []) as unknown as Record<string, unknown>[],
          }
        );
      },
    }),

    defineTool({
      name: 'view_message_details',
      title: 'View Message Details',
      description: 'Get delivery stats, platform breakdown, and metadata for a specific message ID.',
      inputSchema: z.object({
        appKey: appKeyField,
        notificationId: z.string().min(1).max(128).describe('OneSignal notification UUID'),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      _meta: INLINE_STUDIO_META,
      async handler({ appKey, notificationId }) {
        const { api, profile } = os.getAppClient(appKey);
        const msg = await api.getNotification(profile.appId, notificationId);
        return okResult(`Message ${notificationId}: ${msg.successful ?? 0} successful, ${msg.converted ?? 0} clicked.`, {
          view: 'messages',
          appKey: profile.key,
          entityId: notificationId,
          notification: msg as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'view_message_history',
      title: 'View Message Recipient History',
      description: 'Get recipient delivery/click event history for a notification.',
      inputSchema: z.object({
        appKey: appKeyField,
        notificationId: z.string().min(1).max(128),
        events: z.enum(['sent', 'clicked']).default('sent'),
        email: z.string().email().optional(),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, notificationId, events, email }) {
        const { api, profile } = os.getAppClient(appKey);
        const body = new OneSignal.GetNotificationHistoryRequestBody();
        body.app_id = profile.appId;
        body.events = events;
        if (email) body.email = email;
        const res = await api.getNotificationHistory(notificationId, body);
        return okResult(`Fetched ${events} history for ${notificationId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'cancel_message',
      title: 'Cancel Scheduled Message',
      description: 'Cancel a scheduled OneSignal notification before delivery.',
      inputSchema: z.object({
        appKey: appKeyField,
        notificationId: z.string().min(1).max(128),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, notificationId }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.cancelNotification(profile.appId, notificationId);
        return okResult(`Cancelled notification ${notificationId}.`, res as unknown as Record<string, unknown>);
      },
    }),
  ];
}
