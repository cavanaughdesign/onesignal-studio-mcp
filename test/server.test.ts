import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills';
import { createMcpHandler } from '@modelcontextprotocol/server';

import { createServer, createServerRuntime } from '../src/server/server.js';

test('serves MCP v2 tools, UI resource, ResourceTemplates, Prompts, and Skills over 2026-07-28', async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'os-srv-'));
  const runtime = await createServerRuntime({ dataDir });
  runtime.vault.upsertVaultApp({
    key: 'demo',
    name: 'Demo App',
    appId: 'demo-app-id',
    restApiKey: 'os_v2_app_demo_secret_1234',
    setCurrent: true,
  });

  const handler = createMcpHandler(() => createServer(runtime));
  const transport = new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
    fetch: (url, init) => handler.fetch(new Request(url, init)),
  });
  const client = new Client(
    { name: 'onesignal-test-client', version: '1.0.0' },
    { versionNegotiation: { mode: { pin: '2026-07-28' } } }
  );

  await client.connect(transport);
  try {
    assert.equal(client.getProtocolEra(), 'modern');

    // 1. Tools & UI metadata
    const tools = await client.listTools();
    const studioTool = tools.tools.find((t) => t.name === 'open_onesignal_studio');
    assert.ok(studioTool, 'open_onesignal_studio should be registered');
    assert.equal((studioTool._meta as any)?.ui?.resourceUri, 'ui://onesignal/studio.html');
    assert.ok(
      Array.isArray((studioTool._meta as any)?.['com.google.antigravity/ui']?.entrypoints),
      'Antigravity entrypoints should be present'
    );

    // App-only vault tool should NOT be exposed to the model tools/list
    const appOnlyTool = tools.tools.find((t) => t.name === 'app_save_vault_credentials');
    assert.equal(appOnlyTool?.name, 'app_save_vault_credentials');
    assert.deepStrictEqual((appOnlyTool?._meta as any)?.ui?.visibility, ['app']);

    // 2. Call open_onesignal_studio with empty {} (entrypoint launch contract)
    const studioRes = await client.callTool({ name: 'open_onesignal_studio', arguments: {} });
    assert.equal(studioRes.isError, undefined);
    assert.equal((studioRes.structuredContent as any)?.view, 'overview');
    assert.equal((studioRes.structuredContent as any)?.currentAppKey, 'demo');

    // 3. Call list_apps and verify zero secret leaks
    const appsRes = await client.callTool({ name: 'list_apps', arguments: {} });
    assert.equal(JSON.stringify(appsRes).includes('demo_secret_1234'), false);
    assert.equal((appsRes.structuredContent as any)?.currentAppKey, 'demo');

    // 4. Schema validation rejection
    const badSwitch = await client.callTool({ name: 'switch_app', arguments: { appKey: '' } });
    assert.equal(badSwitch.isError, true);

    // 5. Confirmation boundary (non-elicitation fallback preview)
    const previewRemove = await client.callTool({ name: 'remove_app', arguments: { appKey: 'demo' } });
    assert.equal((previewRemove.structuredContent as any)?.confirmationRequired, true);
    const token = (previewRemove.structuredContent as any)?.confirmationToken as string;
    assert.ok(token);

    // 6. Read ui://onesignal/studio.html resource
    const uiRes = await client.readResource({ uri: 'ui://onesignal/studio.html' });
    const first = uiRes.contents[0];
    assert.ok(first && 'text' in first);
    assert.equal(first.mimeType, 'text/html;profile=mcp-app');
    assert.ok(first.text.length > 50);

    // 7. Static resource & ResourceTemplate
    const appsResource = await client.readResource({ uri: 'onesignal://apps' });
    assert.ok('text' in appsResource.contents[0]!);
    const singleAppResource = await client.readResource({ uri: 'onesignal://apps/demo' });
    assert.ok('text' in singleAppResource.contents[0]!);
    assert.equal(JSON.parse(singleAppResource.contents[0]!.text).appId, 'demo-app-id');

    // 8. Prompts
    const prompts = await client.listPrompts();
    assert.ok(prompts.prompts.some((p) => p.name === 'plan-multichannel-campaign'));
    assert.ok(prompts.prompts.some((p) => p.name === 'user-segmentation-strategy'));
    const prompt = await client.getPrompt({
      name: 'plan-multichannel-campaign',
      arguments: { appKey: 'demo', goal: 'Black Friday launch' },
    });
    assert.equal(prompt.messages[0]?.content.type, 'text');

    // 9. Playbooks & Campaign Tasks tools
    const copyRes = await client.callTool({
      name: 'generate_campaign_copy',
      arguments: { prompt: 'Summer sale 20% off', playbook: 'promotion', variants: 2 },
    });
    assert.equal(copyRes.isError, undefined);
    assert.equal((copyRes.structuredContent as any)?.variants?.length, 2);

    const taskRes = await client.callTool({
      name: 'create_campaign_task',
      arguments: { title: 'Verify push deep links', priority: 'high' },
    });
    assert.equal((taskRes.structuredContent as any)?.task?.status, 'todo');

    // 10. Skills over MCP
    const skillsClient = new SkillsClient(client);
    const listedSkills = await skillsClient.list();
    assert.ok(listedSkills.skills.length >= 3);
    const playbook = listedSkills.skills.find((s) => s.uri.includes('onesignal-campaign-playbook'));
    assert.ok(playbook);
    const loadedPlaybook = await skillsClient.read(playbook);
    assert.ok(loadedPlaybook.text.includes('OneSignal Campaign Playbook'));
  } finally {
    await client.close();
    await handler.close();
    runtime.close();
    rmSync(dataDir, { recursive: true, force: true });
  }
});
