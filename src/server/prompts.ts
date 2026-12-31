/**
 * MCP v2 Prompts with completable() argument suggestions.
 */

import { completable, type McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import type { OneSignalService } from './services/onesignal.js';

export function registerPrompts(server: McpServer, os: OneSignalService): void {
  const appCompleter = completable(
    z.string().min(1).max(64).describe('Configured OneSignal app alias'),
    (value) =>
      os.vault
        .listPublicApps()
        .map((a) => a.key)
        .filter((k) => k.startsWith(value))
  );

  server.registerPrompt(
    'plan-multichannel-campaign',
    {
      title: 'Plan Multi-Channel Campaign',
      description: 'Design a safe Push + Email + SMS campaign with audience estimation before sending.',
      argsSchema: z.object({
        appKey: appCompleter,
        goal: z.string().min(1).max(300).describe('Campaign objective'),
      }),
    },
    ({ appKey, goal }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Using app "${appKey}", help me plan a multi-channel OneSignal campaign for: ${goal}.
1. List existing segments with view_segments and templates with view_templates.
2. Estimate reachable audience size with estimate_notification_recipients before proposing any send.
3. Open OneSignal Studio on the composer tab (open_onesignal_studio view="composer") so I can review the live preview.`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'audit-email-deliverability',
    {
      title: 'Audit Email Deliverability',
      description: 'Inspect OneSignal email sender reputation and ISP provider metrics.',
      argsSchema: z.object({
        appKey: appCompleter,
        domain: z.string().min(1).max(255).describe('Sending domain to inspect'),
      }),
    },
    ({ appKey, domain }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Audit email deliverability for app "${appKey}" and sending domain "${domain}":
1. Call get_email_reputation for "${appKey}".
2. Call get_email_provider_metrics and get_email_provider_timeseries for "${domain}" over the last 7 days.
3. Summarize bounce/complaint/inbox risks and open OneSignal Studio on the analytics tab.`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'inspect-journey-funnel',
    {
      title: 'Inspect Journey Funnel',
      description: 'Analyze a OneSignal Journey DAG and per-node conversion drop-off.',
      argsSchema: z.object({
        appKey: appCompleter,
        journeyId: z.string().min(1).max(128).describe('Journey UUID'),
      }),
    },
    ({ appKey, journeyId }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Inspect Journey "${journeyId}" on app "${appKey}":
1. Call get_journey and get_journey_stats.
2. Identify drop-off nodes and optimization opportunities.
3. Open OneSignal Studio on the journeys tab focused on "${journeyId}".`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'review-org-security-audit',
    {
      title: 'Review Organization Security Audit',
      description: 'Inspect recent OneSignal organization audit logs and API key hygiene.',
      argsSchema: z.object({
        organizationId: z.string().min(1).max(128).describe('OneSignal Organization ID'),
      }),
    },
    ({ organizationId }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Review security activity for organization "${organizationId}":
1. Call list_audit_logs for the past 7 days.
2. Call view_app_api_keys for the active app and flag any overly broad or stale keys.
3. Summarize anomalies without echoing any secret tokens.`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'user-segmentation-strategy',
    {
      title: 'User Segmentation Strategy',
      description: 'Design behavioral, demographic, and lifecycle segments for a OneSignal app.',
      argsSchema: z.object({
        appKey: appCompleter,
        goals: z.string().min(1).max(300).optional().describe('Primary retention or engagement goals'),
      }),
    },
    ({ appKey, goals }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Design a user segmentation strategy for app "${appKey}" (goals: ${goals || 'improve engagement & retention'}):
1. Call view_segments to inspect existing segments.
2. Recommend behavioral, lifecycle (new/active/dormant), and tag-based segments with exact OneSignal FilterExpression JSON.
3. Save top presets with save_segment_preset or create them after confirmation.`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'notification-performance-analysis',
    {
      title: 'Notification Performance Analysis',
      description: 'Analyze recent notification delivery and conversion metrics.',
      argsSchema: z.object({
        appKey: appCompleter,
      }),
    },
    ({ appKey }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Analyze notification performance for app "${appKey}":
1. Call view_messages (limit=20) to inspect delivery, failure, and conversion rates.
2. Call view_outcomes for key conversion events.
3. Identify top-performing copy/timing patterns and concrete next actions.`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'push-notification-best-practices',
    {
      title: 'Push Notification Best Practices',
      description: 'Get actionable push copy, timing, and rich media best practices.',
      argsSchema: z.object({
        useCase: z.string().max(200).optional().describe('e.g. cart rescue, release notes, breaking news'),
      }),
    },
    ({ useCase }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Provide OneSignal push notification best practices${useCase ? ` tailored to "${useCase}"` : ''}. Include title/body length targets, frequency capping, deep linking, and A/B testing tips, and offer to generate copy variants via generate_campaign_copy.`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'user-engagement-optimization',
    {
      title: 'User Engagement Optimization',
      description: 'Recommend targeted campaigns, In-App Messages, and Journeys to boost engagement.',
      argsSchema: z.object({
        appKey: appCompleter,
      }),
    },
    ({ appKey }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Optimize user engagement for app "${appKey}":
1. Inspect view_segments, list_in_app_messages, and list_journeys.
2. Propose a multi-touch lifecycle flow (onboarding, activation, re-engagement) using OneSignal Journeys and In-App Messages.`,
          },
        },
      ],
    })
  );

  server.registerPrompt(
    'notification-troubleshooting',
    {
      title: 'Notification Troubleshooting',
      description: 'Diagnose delivery failures, low CTR, or unsubscribed devices.',
      argsSchema: z.object({
        appKey: appCompleter,
        notificationId: z.string().max(128).optional().describe('Optional failing notification UUID'),
      }),
    },
    ({ appKey, notificationId }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Troubleshoot notification delivery on app "${appKey}"${notificationId ? ` for notification "${notificationId}"` : ''}:
1. ${notificationId ? `Call view_message_details for "${notificationId}".` : 'Call view_messages to inspect recent failures/errored sends.'}
2. Check estimate_notification_recipients on target segments.
3. Diagnose APNs/FCM token, opt-in, or filter configuration issues and recommend fixes.`,
          },
        },
      ],
    })
  );
}
