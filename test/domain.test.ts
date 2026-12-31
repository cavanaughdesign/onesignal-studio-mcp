import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { AppVault } from '../src/server/config/vault.js';
import { issueConfirmationToken, verifyConfirmationToken } from '../src/server/services/confirmation.js';
import { HandoffStore } from '../src/server/services/handoff.js';
import { JobService } from '../src/server/services/jobs.js';
import { LocalStudioStore } from '../src/server/services/localStore.js';

test('AppVault discovers env apps, masks secrets, and persists vault apps', () => {
  const dir = mkdtempSync(join(tmpdir(), 'os-vault-'));
  try {
    const vault = new AppVault(dir, {
      ONESIGNAL_STAGING_APP_ID: 'app-staging-123',
      ONESIGNAL_STAGING_API_KEY: 'os_v2_app_secret_staging_9876',
      ONESIGNAL_ORG_API_KEY: 'os_v2_org_secret_1234',
    });

    const initial = vault.listPublicApps();
    assert.equal(initial.length, 1);
    assert.equal(initial[0]?.key, 'staging');
    assert.equal(initial[0]?.maskedRestKey, 'os_v2_••••9876');
    assert.equal(JSON.stringify(initial).includes('secret_staging'), false);
    assert.equal(vault.getOrgKeyStatus().configured, true);

    vault.upsertVaultApp({
      key: 'prod',
      name: 'Production',
      appId: 'app-prod-456',
      restApiKey: 'os_v2_app_prod_xyz1',
      setCurrent: true,
    });
    assert.equal(vault.getCurrentAppKey(), 'prod');

    // Reload from disk in a fresh instance
    const reloaded = new AppVault(dir, {});
    assert.equal(reloaded.getCurrentAppKey(), 'prod');
    assert.equal(reloaded.resolveApp('prod')?.appId, 'app-prod-456');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('HandoffStore issues single-use expiring tokens', () => {
  const store = new HandoffStore(5_000);
  const { token } = store.create({ view: 'composer', appKey: 'prod' });
  const first = store.consume(token);
  assert.deepStrictEqual(first, { view: 'composer', appKey: 'prod' });
  const second = store.consume(token);
  assert.equal(second, null);
});

test('Confirmation tokens bind strictly to action and canonical target', () => {
  const token = issueConfirmationToken('delete_segment', { appId: 'a1', segmentId: 's1' });
  assert.equal(verifyConfirmationToken(token, 'delete_segment', { appId: 'a1', segmentId: 's1' }), true);
  assert.equal(verifyConfirmationToken(token, 'delete_segment', { appId: 'a1', segmentId: 's2' }), false);
  assert.equal(verifyConfirmationToken(token, 'delete_template', { appId: 'a1', segmentId: 's1' }), false);
});

test('JobService persists, completes, and cancels durable jobs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'os-jobs-'));
  try {
    const svc = new JobService(dir);
    const { job } = svc.createJob('export_subscriptions', 'staging');
    svc.updateProgress(job.taskId, 50, 'Halfway');
    svc.completeJob(job.taskId, { csv_file_url: 'https://example.com/export.csv' });

    const reloaded = new JobService(dir);
    const fetched = reloaded.getJob(job.taskId);
    assert.equal(fetched?.status, 'completed');
    assert.equal(fetched?.result?.csv_file_url, 'https://example.com/export.csv');

    const { job: cancellable } = reloaded.createJob('export_events', 'staging');
    const cancelled = reloaded.cancelJob(cancellable.taskId);
    assert.equal(cancelled?.status, 'cancelled');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('LocalStudioStore persists drafts, segment presets, activity log, and campaign tasks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'os-local-'));
  try {
    const store = new LocalStudioStore(dir);
    const draft = store.saveDraft({
      name: 'Launch Promo',
      channel: 'push',
      title: 'Hello',
      body: 'World',
      segments: ['Subscribed Users'],
      favorite: true,
    });
    assert.equal(store.listDrafts().length, 1);

    const preset = store.saveSegmentPreset({
      name: 'VIPs',
      filters: [{ field: 'tag', key: 'plan', relation: '=', value: 'pro' }],
    });
    assert.equal(store.listSegmentPresets().length, 1);

    const task = store.createTask({ title: 'Review copy', priority: 'high' });
    store.updateTask(task.id, { status: 'done' });

    const reloaded = new LocalStudioStore(dir);
    assert.equal(reloaded.listDrafts()[0]?.id, draft.id);
    assert.equal(reloaded.listSegmentPresets()[0]?.id, preset.id);
    assert.equal(reloaded.listTasks({ status: 'done' }).length, 1);
    assert.ok(reloaded.listActivity().length >= 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
