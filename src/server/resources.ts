/**
 * MCP v2 Resources & ResourceTemplates with completable() variable suggestions.
 * Resources are strictly read-only and never expose raw API keys.
 */

import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/server';
import type { JobService } from './services/jobs.js';
import type { OneSignalService } from './services/onesignal.js';

export function registerResources(server: McpServer, os: OneSignalService, jobs: JobService): void {
  // Static resource: configured app profiles (sanitized)
  server.registerResource(
    'onesignal-apps',
    'onesignal://apps',
    {
      title: 'Configured OneSignal Apps',
      description: 'Sanitized list of locally configured OneSignal app profiles and active app key',
      mimeType: 'application/json',
    },
    async (uri) => ({
      contents: [
        {
          uri: uri.href,
          mimeType: 'application/json',
          text: JSON.stringify(
            {
              currentAppKey: os.vault.getCurrentAppKey(),
              orgKeyConfigured: os.vault.getOrgKeyStatus().configured,
              apps: os.vault.listPublicApps(),
            },
            null,
            2
          ),
        },
      ],
    })
  );

  // Template: single app summary
  server.registerResource(
    'onesignal-app-profile',
    new ResourceTemplate('onesignal://apps/{appKey}', {
      list: async () => ({
        resources: os.vault.listPublicApps().map((a) => ({
          uri: `onesignal://apps/${a.key}`,
          name: a.name,
          description: `OneSignal app ${a.appId}`,
          mimeType: 'application/json',
        })),
      }),
      complete: {
        appKey: (value) =>
          os.vault
            .listPublicApps()
            .map((a) => a.key)
            .filter((k) => k.startsWith(value)),
      },
    }),
    {
      title: 'OneSignal App Profile',
      description: 'Sanitized metadata for a specific configured OneSignal app',
      mimeType: 'application/json',
    },
    async (uri, { appKey }) => {
      const key = String(appKey);
      const profile = os.vault.listPublicApps().find((a) => a.key === key);
      if (!profile) {
        throw new Error(`App profile "${key}" not found`);
      }
      return {
        contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(profile, null, 2) }],
      };
    }
  );

  // Template: segments for an app
  server.registerResource(
    'onesignal-app-segments',
    new ResourceTemplate('onesignal://apps/{appKey}/segments', {
      list: undefined,
      complete: {
        appKey: (value) =>
          os.vault
            .listPublicApps()
            .map((a) => a.key)
            .filter((k) => k.startsWith(value)),
      },
    }),
    {
      title: 'OneSignal App Segments',
      description: 'Segments list for a configured OneSignal app',
      mimeType: 'application/json',
    },
    async (uri, { appKey }) => {
      const { api, profile } = os.getAppClient(String(appKey));
      const segments = await api.getSegments(profile.appId, 0, 50);
      return {
        contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(segments, null, 2) }],
      };
    }
  );

  // Template: template detail
  server.registerResource(
    'onesignal-template-detail',
    new ResourceTemplate('onesignal://apps/{appKey}/templates/{templateId}', {
      list: undefined,
      complete: {
        appKey: (value) =>
          os.vault
            .listPublicApps()
            .map((a) => a.key)
            .filter((k) => k.startsWith(value)),
      },
    }),
    {
      title: 'OneSignal Template Detail',
      description: 'Full content and metadata for a OneSignal template',
      mimeType: 'application/json',
    },
    async (uri, { appKey, templateId }) => {
      const { api, profile } = os.getAppClient(String(appKey));
      const tpl = await api.viewTemplate(String(templateId), profile.appId);
      return {
        contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(tpl, null, 2) }],
      };
    }
  );

  // Template: journey DAG detail
  server.registerResource(
    'onesignal-journey-detail',
    new ResourceTemplate('onesignal://apps/{appKey}/journeys/{journeyId}', {
      list: undefined,
      complete: {
        appKey: (value) =>
          os.vault
            .listPublicApps()
            .map((a) => a.key)
            .filter((k) => k.startsWith(value)),
      },
    }),
    {
      title: 'OneSignal Journey DAG',
      description: 'Full node/edge workflow definition for a OneSignal Journey',
      mimeType: 'application/json',
    },
    async (uri, { appKey, journeyId }) => {
      const { api, profile } = os.getAppClient(String(appKey));
      const journey = await api.viewJourney(profile.appId, String(journeyId));
      return {
        contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(journey, null, 2) }],
      };
    }
  );

  // Template: durable job status
  server.registerResource(
    'onesignal-job-detail',
    new ResourceTemplate('onesignal://jobs/{jobId}', {
      list: async () => ({
        resources: jobs.listJobs().slice(0, 25).map((j) => ({
          uri: `onesignal://jobs/${j.taskId}`,
          name: `${j.kind} (${j.status})`,
          mimeType: 'application/json',
        })),
      }),
      complete: {
        jobId: (value) =>
          jobs
            .listJobs()
            .map((j) => j.taskId)
            .filter((id) => id.startsWith(value))
            .slice(0, 20),
      },
    }),
    {
      title: 'Durable Export Job',
      description: 'Status and result URL for a durable OneSignal export job',
      mimeType: 'application/json',
    },
    async (uri, { jobId }) => {
      const job = jobs.getJob(String(jobId));
      if (!job) throw new Error(`Job "${String(jobId)}" not found`);
      return {
        contents: [{ uri: uri.href, mimeType: 'application/json', text: JSON.stringify(job, null, 2) }],
      };
    }
  );
}
