/**
 * Template Management Tools (view, details, create, update, delete, copy across apps).
 */

import * as OneSignal from '@onesignal/node-onesignal';
import * as z from 'zod/v4';
import { checkActionConfirmation } from '../services/confirmation.js';
import type { OneSignalService } from '../services/onesignal.js';
import { defineTool, errResult, okResult, type ToolDef } from './registry.js';

const appKeyField = z.string().min(1).max(64).optional();

export function buildTemplateTools(os: OneSignalService): ToolDef[] {
  return [
    defineTool({
      name: 'view_templates',
      title: 'List Templates',
      description: 'List message templates for the active OneSignal app.',
      inputSchema: z.object({
        appKey: appKeyField,
        limit: z.number().int().min(1).max(50).default(25),
        offset: z.number().int().min(0).default(0),
        channel: z.enum(['push', 'email', 'sms']).optional(),
        name: z.string().max(128).optional(),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, limit, offset, channel, name }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.viewTemplates(profile.appId, limit, offset, channel, name);
        return okResult(`Loaded ${res.templates?.length ?? 0} template(s).`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'view_template_details',
      title: 'View Template Details',
      description: 'Retrieve full content and metadata of a template.',
      inputSchema: z.object({
        appKey: appKeyField,
        templateId: z.string().min(1).max(128),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, templateId }) {
        const { api, profile } = os.getAppClient(appKey);
        const res = await api.viewTemplate(templateId, profile.appId);
        return okResult(`Loaded template "${res.name ?? templateId}".`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'create_template',
      title: 'Create Template',
      description: 'Create a new push or email template.',
      inputSchema: z.object({
        appKey: appKeyField,
        name: z.string().min(1).max(128),
        contents: z.record(z.string(), z.string()).describe('Localized message contents, e.g. { "en": "Hello" }'),
        headings: z.record(z.string(), z.string()).optional(),
        emailSubject: z.string().max(300).optional(),
        emailBody: z.string().max(100_000).optional(),
        isEmail: z.boolean().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appKey, name, contents, headings, emailSubject, emailBody, isEmail }) {
        const { api, profile } = os.getAppClient(appKey);
        const req = new OneSignal.CreateTemplateRequest();
        req.app_id = profile.appId;
        req.name = name;
        req.contents = contents;
        if (headings) req.headings = headings;
        if (emailSubject) req.email_subject = emailSubject;
        if (emailBody) req.email_body = emailBody;
        if (isEmail !== undefined) req.is_email = isEmail;
        const created = await api.createTemplate(req);
        return okResult(`Created template "${name}" (${created.id ?? 'ok'}).`, created as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'update_template',
      title: 'Update Template',
      description: 'Update an existing OneSignal template.',
      inputSchema: z.object({
        appKey: appKeyField,
        templateId: z.string().min(1).max(128),
        name: z.string().min(1).max(128).optional(),
        contents: z.record(z.string(), z.string()).optional(),
        headings: z.record(z.string(), z.string()).optional(),
        emailSubject: z.string().max(300).optional(),
        emailBody: z.string().max(100_000).optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, templateId, name, contents, headings, emailSubject, emailBody }) {
        const { api, profile } = os.getAppClient(appKey);
        const req = new OneSignal.UpdateTemplateRequest();
        if (name) req.name = name;
        if (contents) req.contents = contents;
        if (headings) req.headings = headings;
        if (emailSubject) req.email_subject = emailSubject;
        if (emailBody) req.email_body = emailBody;
        const updated = await api.updateTemplate(templateId, profile.appId, req);
        return okResult(`Updated template ${templateId}.`, updated as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'delete_template',
      title: 'Delete Template',
      description: 'Delete a template (requires confirmation).',
      inputSchema: z.object({
        appKey: appKeyField,
        templateId: z.string().min(1).max(128),
        confirmationToken: z.string().optional(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
      async handler({ appKey, templateId, confirmationToken }, extra) {
        const { api, profile } = os.getAppClient(appKey);
        const check = await checkActionConfirmation({
          action: 'delete_template',
          summary: `Delete template "${templateId}" from app "${profile.name}".`,
          target: { appId: profile.appId, templateId },
          confirmationToken,
          extra,
        });
        if (!check.proceed) {
          if (check.elicitResult) return check.elicitResult;
          if (check.declinedReason) return errResult(check.declinedReason);
          return okResult('Confirmation required to delete template.', check.fallbackPreview!);
        }
        const res = await api.deleteTemplate(templateId, profile.appId);
        return okResult(`Deleted template ${templateId}.`, res as unknown as Record<string, unknown>);
      },
    }),

    defineTool({
      name: 'copy_template_to_app',
      title: 'Copy Template to Another App',
      description: 'Copy a template from the current app to a target OneSignal App ID (requires Organization API Key).',
      inputSchema: z.object({
        appKey: appKeyField,
        templateId: z.string().min(1).max(128),
        targetAppId: z.string().min(1).max(128).describe('Destination OneSignal App ID'),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
      async handler({ appKey, templateId, targetAppId }) {
        const sourceProfile = os.requireApp(appKey);
        const orgApi = os.getOrgClient();
        const req = new OneSignal.CopyTemplateRequest();
        req.target_app_id = targetAppId;
        const copied = await orgApi.copyTemplateToApp(templateId, sourceProfile.appId, req);
        return okResult(`Copied template ${templateId} to app ${targetAppId}.`, copied as unknown as Record<string, unknown>);
      },
    }),
  ];
}
