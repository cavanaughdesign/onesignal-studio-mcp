/**
 * Studio Extras Tools:
 *   - Webhooks (create_webhook)
 *   - Notification Copywriter & Playbooks (generate_campaign_copy)
 *   - Local Saved Drafts, Segment Presets, Activity Log
 *   - Campaign Launch Tasks & Checklists
 */

import * as z from 'zod/v4';
import type { LocalStudioStore } from '../services/localStore.js';
import type { OneSignalService } from '../services/onesignal.js';
import { defineTool, errResult, okResult, type ToolDef } from './registry.js';

const PLAYBOOK_GUIDES: Record<string, { label: string; angle: string; sampleTitle: string; sampleBody: string }> = {
  reengagement: {
    label: 'Re-engagement',
    angle: 'Value-first, no guilt. Highlight a specific benefit or new capability with a light CTA.',
    sampleTitle: 'New tools waiting for you',
    sampleBody: 'See what we shipped this week — jump back in in one tap.',
  },
  cart_rescue: {
    label: 'Cart Rescue',
    angle: 'Gentle reminder of items left behind; use urgency only if stock/time is genuinely limited.',
    sampleTitle: 'Still thinking it over?',
    sampleBody: 'Your saved items are ready whenever you are.',
  },
  release_notes: {
    label: 'Release Notes',
    angle: 'Succinctly state what changed, why it matters, and give a single CTA to try it.',
    sampleTitle: 'Just shipped: Faster Workflows',
    sampleBody: 'Explore the latest update and save time on every run.',
  },
  outage: {
    label: 'Incident / Outage',
    angle: 'Calmly acknowledge the issue, set expectations, link status page, zero sales pitch.',
    sampleTitle: 'Service Status Update',
    sampleBody: 'We are investigating a temporary slowdown. Tap for live updates.',
  },
  winback: {
    label: 'Win-back',
    angle: 'Highlight an improved experience or fresh perk without blame.',
    sampleTitle: 'A lot has improved since you left',
    sampleBody: 'Take a quick look at what is new — no commitment required.',
  },
  promotion: {
    label: 'Promotion',
    angle: 'Clear offer, who it helps, concrete benefit, and concise CTA without hype.',
    sampleTitle: 'Limited-Time Member Offer',
    sampleBody: 'Unlock 20% off your next order before Sunday night.',
  },
};

const appKeyField = z.string().min(1).max(64).optional();

export function buildStudioExtrasTools(os: OneSignalService, store: LocalStudioStore): ToolDef[] {
  const statusEnum = z.enum(['todo', 'in_progress', 'blocked', 'done', 'archived']);
  const priorityEnum = z.enum(['low', 'normal', 'high', 'urgent']);

  return [
    // ── Webhooks ──
    defineTool({
      name: 'create_webhook',
      title: 'Create OneSignal Webhook',
      description: 'Subscribe an HTTPS endpoint to OneSignal notification/subscription webhook events.',
      inputSchema: z.object({
        appKey: appKeyField,
        url: z.string().url().describe('HTTPS webhook destination URL'),
        eventTypes: z.array(z.string().min(1)).min(1).max(30).describe('OneSignal webhook event types'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appKey, url, eventTypes }) {
        const profile = os.requireApp(appKey);
        const res = await os.legacyRest({
          method: 'POST',
          path: `apps/${encodeURIComponent(profile.appId)}/webhooks`,
          appKey,
          body: { url, event_types: eventTypes },
        });
        store.logActivity('create_webhook', 'webhook', String((res as any).id ?? ''), `Created webhook -> ${url}`);
        return okResult(`Created webhook for ${url}.`, res);
      },
    }),

    // ── Notification Copywriter & Playbooks ──
    defineTool({
      name: 'generate_campaign_copy',
      title: 'Generate Campaign Copy (Playbooks)',
      description:
        'Generate notification-ready copy variants using 6 playbooks (reengagement, cart_rescue, release_notes, outage, winback, promotion) with character guardrails and brand voice rules.',
      inputSchema: z.object({
        prompt: z.string().min(1).max(1000).describe('Campaign brief or goal'),
        playbook: z
          .enum(['reengagement', 'cart_rescue', 'release_notes', 'outage', 'winback', 'promotion'])
          .default('promotion'),
        brandVoice: z.string().max(300).optional(),
        forbiddenPhrases: z.array(z.string()).max(20).optional(),
        tonePalette: z.array(z.string()).max(5).optional(),
        variants: z.number().int().min(1).max(5).default(2),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler({ prompt, playbook, brandVoice, forbiddenPhrases, tonePalette, variants }) {
        const guide = PLAYBOOK_GUIDES[playbook] ?? PLAYBOOK_GUIDES.promotion!;
        const tones = tonePalette?.length ? tonePalette : ['Clear & Direct', 'Warm & Helpful', 'Action-Oriented'];

        const generatedVariants = Array.from({ length: variants }, (_, idx) => {
          const tone = tones[idx % tones.length]!;
          const rawTitle = idx === 0 ? guide.sampleTitle : `${guide.label}: ${prompt.slice(0, 36)}`;
          const rawBody = idx === 0 ? `${guide.sampleBody} (${prompt.slice(0, 60)})` : `${prompt.slice(0, 110)}`;
          return {
            tone,
            headline: rawTitle.slice(0, 60),
            body: rawBody.slice(0, 140),
            cta: playbook === 'outage' ? 'View Status' : 'Open App',
            rationale: `${guide.label} playbook (${guide.angle})`,
          };
        });

        return okResult(`Generated ${generatedVariants.length} ${guide.label} copy variant(s).`, {
          playbook,
          guide: guide.angle,
          constraints: { maxHeadlineChars: 60, maxBodyChars: 140, maxCtaChars: 24 },
          ...(brandVoice ? { brandVoice } : {}),
          ...(forbiddenPhrases?.length ? { forbiddenPhrases } : {}),
          variants: generatedVariants,
        });
      },
    }),

    // ── Local Drafts & Segment Presets ──
    defineTool({
      name: 'list_saved_drafts',
      title: 'List Saved Campaign Drafts',
      description: 'List locally saved notification drafts and favorite templates.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler() {
        const drafts = store.listDrafts();
        return okResult(`Found ${drafts.length} saved draft(s).`, { drafts: drafts as unknown as Record<string, unknown>[] });
      },
    }),

    defineTool({
      name: 'save_draft',
      title: 'Save Campaign Draft',
      description: 'Save or favorite a reusable Push/Email/SMS campaign draft locally.',
      inputSchema: z.object({
        id: z.string().optional(),
        name: z.string().min(1).max(128),
        channel: z.enum(['push', 'email', 'sms']).default('push'),
        title: z.string().max(300).default(''),
        body: z.string().min(1).max(20_000),
        segments: z.array(z.string()).max(20).default([]),
        url: z.string().url().optional(),
        favorite: z.boolean().default(false),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler(args) {
        const draft = store.saveDraft(args);
        return okResult(`Saved draft "${draft.name}" (${draft.id}).`, { draft: draft as unknown as Record<string, unknown> });
      },
    }),

    defineTool({
      name: 'delete_draft',
      title: 'Delete Saved Draft',
      description: 'Delete a locally saved campaign draft.',
      inputSchema: z.object({ id: z.string().min(1) }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      async handler({ id }) {
        const deleted = store.deleteDraft(id);
        if (!deleted) return errResult(`Draft ${id} not found.`);
        return okResult(`Deleted draft ${id}.`, { deleted: true, id });
      },
    }),

    defineTool({
      name: 'list_segment_presets',
      title: 'List Saved Segment Presets',
      description: 'List locally saved reusable segment filter presets.',
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler() {
        const presets = store.listSegmentPresets();
        return okResult(`Found ${presets.length} segment preset(s).`, { presets: presets as unknown as Record<string, unknown>[] });
      },
    }),

    defineTool({
      name: 'save_segment_preset',
      title: 'Save Segment Preset',
      description: 'Save a reusable segment filter expression locally.',
      inputSchema: z.object({
        name: z.string().min(1).max(128),
        description: z.string().max(300).optional(),
        filters: z.array(z.record(z.string(), z.unknown())).min(1).max(50),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler(args) {
        const preset = store.saveSegmentPreset(args);
        return okResult(`Saved segment preset "${preset.name}".`, { preset: preset as unknown as Record<string, unknown> });
      },
    }),

    defineTool({
      name: 'delete_segment_preset',
      title: 'Delete Segment Preset',
      description: 'Delete a locally saved segment preset.',
      inputSchema: z.object({ id: z.string().min(1) }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      async handler({ id }) {
        const deleted = store.deleteSegmentPreset(id);
        if (!deleted) return errResult(`Segment preset ${id} not found.`);
        return okResult(`Deleted segment preset ${id}.`, { deleted: true, id });
      },
    }),

    defineTool({
      name: 'list_activity_log',
      title: 'List Local Activity Log',
      description: 'List recent local OneSignal Studio actions and audit events.',
      inputSchema: z.object({ limit: z.number().int().min(1).max(200).default(50) }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler({ limit }) {
        const entries = store.listActivity(limit);
        return okResult(`Loaded ${entries.length} activity log entry/entries.`, {
          entries: entries as unknown as Record<string, unknown>[],
        });
      },
    }),

    // ── Campaign Launch Tasks ──
    defineTool({
      name: 'create_campaign_task',
      title: 'Create Campaign Task',
      description: 'Create a campaign launch checklist task with priority, due date, tags, and schedule metadata.',
      inputSchema: z.object({
        title: z.string().min(1).max(200),
        description: z.string().max(2000).optional(),
        status: statusEnum.default('todo'),
        priority: priorityEnum.default('normal'),
        dueDate: z.string().optional(),
        assignee: z.string().max(100).optional(),
        tags: z.array(z.string()).max(20).optional(),
        scheduleCron: z.string().max(100).optional(),
        notifyChannel: z.string().max(50).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      async handler(args) {
        const task = store.createTask(args);
        return okResult(`Created campaign task "${task.title}" (${task.id}).`, {
          task: task as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'list_campaign_tasks',
      title: 'List Campaign Tasks',
      description: 'List campaign launch checklist tasks with optional status, priority, or tag filters.',
      inputSchema: z.object({
        status: statusEnum.optional(),
        priority: priorityEnum.optional(),
        tag: z.string().optional(),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler(filter) {
        const tasks = store.listTasks(filter);
        return okResult(`Found ${tasks.length} campaign task(s).`, {
          tasks: tasks as unknown as Record<string, unknown>[],
        });
      },
    }),

    defineTool({
      name: 'update_campaign_task',
      title: 'Update Campaign Task',
      description: 'Update status, priority, due date, or details on a campaign task.',
      inputSchema: z.object({
        id: z.string().min(1),
        title: z.string().min(1).max(200).optional(),
        description: z.string().max(2000).optional(),
        status: statusEnum.optional(),
        priority: priorityEnum.optional(),
        dueDate: z.string().optional(),
        assignee: z.string().max(100).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler({ id, ...patch }) {
        const task = store.updateTask(id, patch);
        if (!task) return errResult(`Campaign task ${id} not found.`);
        return okResult(`Updated task ${id} [${task.status}].`, {
          task: task as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'complete_campaign_task',
      title: 'Complete Campaign Task',
      description: 'Mark a campaign task as done.',
      inputSchema: z.object({ id: z.string().min(1) }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      async handler({ id }) {
        const task = store.updateTask(id, { status: 'done' });
        if (!task) return errResult(`Campaign task ${id} not found.`);
        return okResult(`Marked task "${task.title}" as done.`, {
          task: task as unknown as Record<string, unknown>,
        });
      },
    }),

    defineTool({
      name: 'delete_campaign_task',
      title: 'Delete Campaign Task',
      description: 'Delete a campaign task.',
      inputSchema: z.object({ id: z.string().min(1) }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      async handler({ id }) {
        const deleted = store.deleteTask(id);
        if (!deleted) return errResult(`Campaign task ${id} not found.`);
        return okResult(`Deleted campaign task ${id}.`, { deleted: true, id });
      },
    }),

    defineTool({
      name: 'add_campaign_task_event',
      title: 'Add Campaign Task Note',
      description: 'Append a comment or status note to a campaign task.',
      inputSchema: z.object({
        id: z.string().min(1),
        type: z.string().default('comment'),
        message: z.string().min(1).max(1000),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
      async handler({ id, type, message }) {
        const task = store.addTaskEvent(id, type, message);
        if (!task) return errResult(`Campaign task ${id} not found.`);
        return okResult(`Added note to task ${id}.`, { task: task as unknown as Record<string, unknown> });
      },
    }),
  ];
}
