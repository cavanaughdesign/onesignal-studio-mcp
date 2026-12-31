/**
 * Secured Streamable HTTP + Standalone UI Entry Point.
 *
 * Uses `createMcpHandler` with:
 *   - Host header validation (`localhostHostValidation` / `hostHeaderValidationResponse`)
 *   - Origin header validation (`originValidationResponse`)
 *   - Optional Bearer token verification (`ONESIGNAL_MCP_BEARER_TOKEN`)
 *   - `/healthz`, `/mcp-app.html` (`Cache-Control: no-store`), `/api/studio/handoff`, `/api/studio/tool`
 */

import { timingSafeEqual } from 'node:crypto';
import { createServer as createNodeHttpServer, type Server as NodeHttpServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import {
  createMcpHandler,
  hostHeaderValidationResponse,
  localhostAllowedHostnames,
  localhostAllowedOrigins,
  originValidationResponse,
} from '@modelcontextprotocol/server';
import { createServer, createServerRuntime, invokeStudioTool, type ServerRuntime } from './server.js';
import { loadStudioHtml } from './tools/studioApp.js';

function checkBearerToken(request: Request, expectedToken: string | null): Response | null {
  if (!expectedToken) return null;
  const auth = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(auth);
  if (!match?.[1]) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', 'WWW-Authenticate': 'Bearer' },
    });
  }
  const actual = Buffer.from(match[1].trim(), 'utf8');
  const expected = Buffer.from(expectedToken, 'utf8');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return new Response(JSON.stringify({ error: 'Invalid token' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', 'WWW-Authenticate': 'Bearer error="invalid_token"' },
    });
  }
  return null;
}

export function createHttpApp(runtime: ServerRuntime) {
  const mcpHandler = createMcpHandler(() => createServer(runtime));

  const app = {
    async fetch(request: Request): Promise<Response> {
      const hostRejection = hostHeaderValidationResponse(request, localhostAllowedHostnames());
      if (hostRejection) return hostRejection;

      const originRejection = originValidationResponse(request, localhostAllowedOrigins());
      if (originRejection) return originRejection;

      const url = new URL(request.url);

      if (request.method === 'GET' && url.pathname === '/healthz') {
        return new Response(JSON.stringify({ ok: true, apps: runtime.vault.listPublicApps().length }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }

      if (request.method === 'GET' && (url.pathname === '/mcp-app.html' || url.pathname === '/app')) {
        return new Response(loadStudioHtml(runtime.config), {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        });
      }

      if (request.method === 'GET' && url.pathname === '/api/studio/handoff') {
        const token = url.searchParams.get('token') ?? '';
        const payload = token ? runtime.handoffs.consume(token) : null;
        if (!payload) {
          return new Response(JSON.stringify({ error: 'Handoff token invalid or expired' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
          });
        }
        return new Response(JSON.stringify({ payload }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }

      if (request.method === 'POST' && url.pathname === '/api/studio/tool') {
        if (request.headers.get('x-onesignal-studio') !== '1') {
          return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 });
        }
        const authErr = checkBearerToken(request, runtime.config.bearerToken);
        if (authErr) return authErr;

        const body = (await request.json().catch(() => null)) as {
          name?: string;
          arguments?: Record<string, unknown>;
        } | null;
        if (!body?.name) {
          return new Response(JSON.stringify({ error: 'Missing tool name' }), { status: 400 });
        }
        const result = await invokeStudioTool(runtime, body.name, body.arguments ?? {});
        return new Response(JSON.stringify(result), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        });
      }

      if (url.pathname === '/mcp') {
        const authErr = checkBearerToken(request, runtime.config.bearerToken);
        if (authErr) return authErr;
        return mcpHandler.fetch(request);
      }

      return new Response('Not found', { status: 404 });
    },
  };

  return { app, mcpHandler };
}

export async function startNodeHttpServer(runtime: ServerRuntime, port = runtime.config.httpPort): Promise<{
  server: NodeHttpServer;
  port: number;
  close: () => Promise<void>;
}> {
  const { app, mcpHandler } = createHttpApp(runtime);
  const server = createNodeHttpServer(async (req, res) => {
    try {
      const host = req.headers.host || `127.0.0.1:${port}`;
      const url = new URL(req.url ?? '/', `http://${host}`);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
      }

      let bodyBuffer: Buffer | undefined;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 2_097_152) {
            res.writeHead(413, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Body too large' }));
            return;
          }
          chunks.push(Buffer.from(chunk));
        }
        bodyBuffer = Buffer.concat(chunks);
      }

      const webReq = new Request(url.toString(), {
        method: req.method,
        headers,
        ...(bodyBuffer ? { body: new Uint8Array(bodyBuffer) } : {}),
      });
      const webRes = await app.fetch(webReq);
      res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
      const arrayBuf = await webRes.arrayBuffer();
      res.end(Buffer.from(arrayBuf));
    } catch (err) {
      console.error('[onesignal-mcp] HTTP request error:', err instanceof Error ? err.message : err);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Internal server error' }));
      }
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;

  return {
    server,
    port: actualPort,
    async close() {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await mcpHandler.close();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const runtime = await createServerRuntime();
  const started = await startNodeHttpServer(runtime);
  console.error(`[onesignal-mcp] Streamable HTTP server listening at http://127.0.0.1:${started.port}/mcp`);

  const shutdown = async () => {
    await started.close();
    runtime.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}
