/**
 * Typed MCP v2 Tool Registry.
 *
 * Bridges standard `server.registerTool` and `@modelcontextprotocol/ext-apps/server`
 * `registerAppTool` while enforcing Zod v4 schemas, output schemas, annotations,
 * and consistent error/JSON result formatting.
 */

import type { CallToolResult, InputRequiredResult, McpServer, ToolAnnotations } from '@modelcontextprotocol/server';
import { registerAppTool } from '@modelcontextprotocol/ext-apps/server';
import * as z from 'zod/v4';
import { sanitizeOneSignalError } from '../services/onesignal.js';

export const STUDIO_APP_URI = 'ui://onesignal/studio.html';

export const INLINE_STUDIO_META = {
  ui: { resourceUri: STUDIO_APP_URI },
};

export const APP_ONLY_META = {
  ui: { visibility: ['app'] as Array<'app' | 'model'> },
};

export type ToolHandlerResult = CallToolResult | InputRequiredResult;

export interface ToolDef<TInput extends z.ZodType = z.ZodType, TOutput extends z.ZodType = z.ZodType> {
  name: string;
  title: string;
  description: string;
  inputSchema: TInput;
  outputSchema?: TOutput;
  annotations: ToolAnnotations;
  _meta?: Record<string, unknown>;
  handler: (args: z.infer<TInput>, extra: Record<string, unknown>) => Promise<ToolHandlerResult>;
}

export function defineTool<TInput extends z.ZodType, TOutput extends z.ZodType = z.ZodType>(
  def: ToolDef<TInput, TOutput>
): ToolDef<TInput, TOutput> {
  return def;
}

export function okResult(summary: string, structuredContent: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: 'text', text: summary }],
    structuredContent,
  };
}

export function errResult(message: string, details?: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: 'text', text: message }],
    ...(details ? { structuredContent: { error: message, ...details } } : {}),
    isError: true,
  };
}

export function registerToolDefs(server: McpServer, defs: ToolDef[]): void {
  for (const def of defs) {
    const wrappedHandler = async (args: unknown, extra: unknown): Promise<ToolHandlerResult> => {
      try {
        return await def.handler(args, (extra ?? {}) as Record<string, unknown>);
      } catch (err) {
        const sanitized = sanitizeOneSignalError(err, def.name);
        return errResult(sanitized.message, {
          correlationId: sanitized.correlationId,
          ...(sanitized.statusCode ? { statusCode: sanitized.statusCode } : {}),
        });
      }
    };

    const hasUiMeta = Boolean(def._meta && ('ui' in def._meta || 'ui/resourceUri' in def._meta));
    if (hasUiMeta) {
      registerAppTool(
        server,
        def.name,
        {
          title: def.title,
          description: def.description,
          inputSchema: def.inputSchema,
          ...(def.outputSchema ? { outputSchema: def.outputSchema } : {}),
          annotations: def.annotations,
          _meta: def._meta as { ui?: { resourceUri?: string; visibility?: Array<'model' | 'app'> }; [key: string]: unknown },
        },
        wrappedHandler as any
      );
    } else {
      server.registerTool(
        def.name,
        {
          title: def.title,
          description: def.description,
          inputSchema: def.inputSchema,
          ...(def.outputSchema ? { outputSchema: def.outputSchema } : {}),
          annotations: def.annotations,
          ...(def._meta ? { _meta: def._meta } : {}),
        },
        wrappedHandler as any
      );
    }
  }
}
