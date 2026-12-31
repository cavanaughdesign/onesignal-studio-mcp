import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

test('compiled stdio server responds cleanly with zero stdout noise', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'os-stdio-'));
  const transport = new StdioClientTransport({
    command: 'node',
    args: ['dist/server/stdio.js', `--data-dir=${dataDir}`, '--no-standalone-ui'],
    stderr: 'pipe',
  });
  const client = new Client(
    { name: 'stdio-test', version: '1.0.0' },
    { versionNegotiation: { mode: 'auto' } }
  );

  await client.connect(transport);
  try {
    const tools = await client.listTools();
    assert.ok(tools.tools.some((t) => t.name === 'open_onesignal_studio'));
    const appsRes = await client.callTool({ name: 'list_apps', arguments: {} });
    assert.equal(appsRes.isError, undefined);
  } finally {
    await client.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
