/**
 * OneSignal Studio MCP v2 Server Factory.
 *
 * Shared dependencies (vault, OneSignal client adapter, durable job store,
 * handoff tokens, skills catalog, tasks store) are initialized once per process,
 * while `createServer(runtime)` constructs a fresh stateless McpServer per request.
 */

import { McpServer, type ServerExtension } from '@modelcontextprotocol/server';
import { getRuntimeConfig, type ServerRuntimeConfig } from './config/env.js';
import { AppVault } from './config/vault.js';
import { initSkillCatalog, type LoadedSkillCatalog } from './extensions/skills.js';
import { createTasksExtension } from './extensions/tasks.js';
import { registerPrompts } from './prompts.js';
import { registerResources } from './resources.js';
import { HandoffStore } from './services/handoff.js';
import { JobService } from './services/jobs.js';
import { LocalStudioStore } from './services/localStore.js';
import { OneSignalService } from './services/onesignal.js';
import { buildAnalyticsTools } from './tools/analytics.js';
import { buildAppTools } from './tools/apps.js';
import { buildInAppMessageTools } from './tools/inAppMessages.js';
import { buildJourneyTools } from './tools/journeys.js';
import { buildLiveActivityTools } from './tools/liveActivities.js';
import { buildMessagingTools } from './tools/messaging.js';
import { errResult, registerToolDefs, type ToolDef, type ToolHandlerResult } from './tools/registry.js';
import { buildSegmentTools } from './tools/segments.js';
import { buildStudioAppTools, registerStudioUiResource } from './tools/studioApp.js';
import { buildStudioExtrasTools } from './tools/studioExtras.js';
import { buildTemplateTools } from './tools/templates.js';
import { buildUserTools } from './tools/users.js';

export const SERVER_INFO = {
  name: 'onesignal-studio-mcp',
  version: '3.0.0',
} as const;

export interface ServerRuntime {
  config: ServerRuntimeConfig;
  vault: AppVault;
  os: OneSignalService;
  jobs: JobService;
  localStore: LocalStudioStore;
  handoffs: HandoffStore;
  skillCatalog: LoadedSkillCatalog | null;
  tasks: ReturnType<typeof createTasksExtension>;
  toolMap?: Map<string, ToolDef>;
  close: () => void;
}

export async function createServerRuntime(
  overrides?: Partial<ServerRuntimeConfig>
): Promise<ServerRuntime> {
  const baseConfig = getRuntimeConfig();
  const config: ServerRuntimeConfig = { ...baseConfig, ...overrides };
  const vault = new AppVault(config.dataDir);
  const os = new OneSignalService(vault);
  const jobs = new JobService(config.dataDir);
  const localStore = new LocalStudioStore(config.dataDir);
  const handoffs = new HandoffStore();
  const skillCatalog = await initSkillCatalog(config);
  const tasks = createTasksExtension();

  return {
    config,
    vault,
    os,
    jobs,
    localStore,
    handoffs,
    skillCatalog,
    tasks,
    close() {
      tasks.taskStore.close();
    },
  };
}

export function buildAllToolDefs(runtime: ServerRuntime): ToolDef[] {
  return [
    ...buildStudioAppTools(runtime.os, runtime.jobs, runtime.localStore, runtime.handoffs, runtime.config),
    ...buildAppTools(runtime.os),
    ...buildMessagingTools(runtime.os),
    ...buildInAppMessageTools(runtime.os),
    ...buildJourneyTools(runtime.os),
    ...buildSegmentTools(runtime.os),
    ...buildTemplateTools(runtime.os),
    ...buildUserTools(runtime.os),
    ...buildLiveActivityTools(runtime.os),
    ...buildAnalyticsTools(runtime.os, runtime.jobs),
    ...buildStudioExtrasTools(runtime.os, runtime.localStore),
  ];
}

export function createServer(runtime: ServerRuntime): McpServer {
  const extensions: ServerExtension[] = [runtime.tasks.tasksExtension];
  if (runtime.skillCatalog) {
    extensions.push(runtime.skillCatalog);
  }

  const server = new McpServer(SERVER_INFO, { extensions });
  const tools = buildAllToolDefs(runtime);

  registerToolDefs(server, tools);
  registerStudioUiResource(server, runtime.config);
  registerResources(server, runtime.os, runtime.jobs);
  registerPrompts(server, runtime.os);

  return server;
}

export async function invokeStudioTool(
  runtime: ServerRuntime,
  name: string,
  args: Record<string, unknown> = {}
): Promise<ToolHandlerResult> {
  if (!runtime.toolMap) {
    runtime.toolMap = new Map(buildAllToolDefs(runtime).map((d) => [d.name, d]));
  }
  const def = runtime.toolMap.get(name);
  if (!def) {
    return errResult(`Unknown tool: ${name}`);
  }
  const parsed = def.inputSchema.safeParse(args);
  if (!parsed.success) {
    return errResult(`Invalid arguments for ${name}: ${parsed.error.message}`);
  }
  try {
    return await def.handler(parsed.data, {});
  } catch (err) {
    return errResult(err instanceof Error ? err.message : `Tool ${name} failed`);
  }
}
