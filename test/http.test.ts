import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { createHttpApp, startNodeHttpServer } from '../src/server/http.js';
import { createServerRuntime } from '../src/server/server.js';

test('HTTP security: rejects non-localhost Host/Origin and enforces Bearer token when configured', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'os-http-'));
  const runtime = await createServerRuntime({ dataDir, bearerToken: 'top-secret-token' });
  const { app, mcpHandler } = createHttpApp(runtime);

  try {
    const badHost = await app.fetch(new Request('http://evil.example/mcp', { method: 'POST' }));
    assert.equal(badHost.status, 403);

    const badOrigin = await app.fetch(
      new Request('http://localhost/mcp', { method: 'POST', headers: { Origin: 'https://evil.example' } })
    );
    assert.equal(badOrigin.status, 403);

    const unauthMcp = await app.fetch(
      new Request('http://127.0.0.1/mcp', { method: 'POST', headers: { Host: '127.0.0.1' } })
    );
    assert.equal(unauthMcp.status, 401);

    const health = await app.fetch(
      new Request('http://127.0.0.1/healthz', { method: 'GET', headers: { Host: '127.0.0.1' } })
    );
    assert.equal(health.status, 200);
  } finally {
    await mcpHandler.close();
    runtime.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});

test('Standalone UI GET /mcp-app.html serves HTML with Cache-Control: no-store over real socket', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'os-http-sock-'));
  const runtime = await createServerRuntime({ dataDir });
  const started = await startNodeHttpServer(runtime, 0);

  try {
    const res = await fetch(`http://127.0.0.1:${started.port}/mcp-app.html`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    const html = await res.text();
    assert.ok(html.includes('<!doctype html>') || html.includes('<!DOCTYPE html>'));
  } finally {
    await started.close();
    runtime.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
