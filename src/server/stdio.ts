/**
 * stdio entry point — used by Antigravity, Claude Desktop, VS Code, and MCP Inspector.
 *
 * Logs strictly to stderr so stdout remains a clean JSON-RPC channel.
 * Optionally serves the standalone loopback UI on 127.0.0.1 for fullscreen pop-out fallback
 * (disable with `--no-standalone-ui`).
 */

import { createServer as createNodeHttpServer, type Server as NodeHttpServer } from 'node:http';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { createServer, createServerRuntime, invokeStudioTool, SERVER_INFO, type ServerRuntime } from './server.js';
import { loadStudioHtml } from './tools/studioApp.js';

function startStandaloneLoopbackServer(runtime: ServerRuntime): NodeHttpServer | null {
  if (process.argv.includes('--no-standalone-ui')) return null;

  const port = runtime.config.standalonePort;
  const server = createNodeHttpServer(async (req, res) => {
    const rawHost = (req.headers.host ?? '').toLowerCase();
    const hostname = rawHost.startsWith('[') ? rawHost.slice(0, rawHost.indexOf(']') + 1) : rawHost.split(':')[0];
    if (hostname !== '127.0.0.1' && hostname !== 'localhost' && hostname !== '[::1]') {
      res.writeHead(403, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Forbidden host' }));
      return;
    }

    const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);

    if (req.method === 'GET' && (url.pathname === '/mcp-app.html' || url.pathname === '/')) {
      const html = loadStudioHtml(runtime.config);
      res
        .writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        })
        .end(html);
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/studio/handoff') {
      const token = url.searchParams.get('token') ?? '';
      const payload = token ? runtime.handoffs.consume(token) : null;
      if (!payload) {
        res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(
          JSON.stringify({ error: 'Handoff token invalid or expired' })
        );
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(
        JSON.stringify({ payload })
      );
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/studio/tool') {
      if (req.headers['x-onesignal-studio'] !== '1') {
        res.writeHead(403, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Forbidden' }));
        return;
      }
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const chunk of req) {
        total += chunk.length;
        if (total > 1_048_576) {
          res.writeHead(413, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Payload too large' }));
          return;
        }
        chunks.push(Buffer.from(chunk));
      }
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
          name?: string;
          arguments?: Record<string, unknown>;
        };
        if (!body.name) {
          res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: 'Missing tool name' }));
          return;
        }
        const result = await invokeStudioTool(runtime, body.name, body.arguments ?? {});
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(
          JSON.stringify(result)
        );
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' }).end(
          JSON.stringify({ error: err instanceof Error ? err.message : 'Bad request' })
        );
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[onesignal-mcp] Standalone UI port 127.0.0.1:${port} already in use; skipping duplicate listener.`);
    } else {
      console.error('[onesignal-mcp] Standalone UI server error:', err.message);
    }
  });

  server.listen(port, '127.0.0.1');
  return server;
}

try {
  const runtime = await createServerRuntime();
  const standaloneServer = startStandaloneLoopbackServer(runtime);
  const handle = serveStdio(() => createServer(runtime));

  console.error(`[onesignal-mcp] ${SERVER_INFO.name} v${SERVER_INFO.version} listening on stdio`);

  let shuttingDown = false;
  const shutdown = async (reason: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.error(`[onesignal-mcp] shutting down (${reason})`);
    standaloneServer?.close();
    await handle.close().catch(() => {});
    runtime.close();
    process.exit(0);
  };

  process.stdin.on('end', () => void shutdown('stdin-eof'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
} catch (err) {
  console.error('[onesignal-mcp] fatal startup error:', err instanceof Error ? err.message : err);
  process.exit(1);
}
