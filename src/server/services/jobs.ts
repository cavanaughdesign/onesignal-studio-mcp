/**
 * Durable disk-backed Job Service for long-running OneSignal exports and batch operations.
 * Integrates with MCP Tasks (io.modelcontextprotocol/tasks) and fallback job tools.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export type JobStatus = 'working' | 'input_required' | 'completed' | 'failed' | 'cancelled';

export interface DurableJob {
  taskId: string;
  kind: 'export_subscriptions' | 'export_events' | 'batch_operation';
  appKey: string;
  callerId: string;
  status: JobStatus;
  statusMessage?: string;
  progress?: number;
  createdAt: string;
  lastUpdatedAt: string;
  ttlMs: number;
  pollIntervalMs: number;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

export class JobService {
  private readonly jobsPath: string;
  private jobs = new Map<string, DurableJob>();
  private controllers = new Map<string, AbortController>();
  private onChange?: (job: DurableJob) => void;

  constructor(dataDir: string, onChange?: (job: DurableJob) => void) {
    this.jobsPath = join(dataDir, 'jobs.json');
    this.onChange = onChange;
    this.load();
  }

  public setOnChange(cb: (job: DurableJob) => void): void {
    this.onChange = cb;
  }

  private load(): void {
    if (!existsSync(this.jobsPath)) return;
    try {
      const parsed = JSON.parse(readFileSync(this.jobsPath, 'utf8')) as DurableJob[];
      for (const job of parsed) {
        // Recover interrupted in-flight jobs on startup
        if (job.status === 'working') {
          job.status = 'failed';
          job.statusMessage = 'Interrupted by server restart';
          job.error = { code: -32000, message: 'Server restarted while job was in progress' };
          job.lastUpdatedAt = new Date().toISOString();
        }
        this.jobs.set(job.taskId, job);
      }
    } catch {
      console.error(`[onesignal-mcp] Failed to load jobs from ${this.jobsPath}`);
    }
  }

  private persist(): void {
    try {
      const list = Array.from(this.jobs.values()).slice(-200);
      writeFileSync(this.jobsPath, JSON.stringify(list, null, 2), 'utf8');
    } catch (err) {
      console.error('[onesignal-mcp] Failed to persist jobs:', err);
    }
  }

  public createJob(
    kind: DurableJob['kind'],
    appKey: string,
    callerId = 'local',
    ttlMs = 3_600_000
  ): { job: DurableJob; signal: AbortSignal } {
    const now = new Date().toISOString();
    const job: DurableJob = {
      taskId: `osjob_${randomUUID()}`,
      kind,
      appKey,
      callerId,
      status: 'working',
      statusMessage: `Starting ${kind}...`,
      progress: 0,
      createdAt: now,
      lastUpdatedAt: now,
      ttlMs,
      pollIntervalMs: 1500,
    };
    const controller = new AbortController();
    this.jobs.set(job.taskId, job);
    this.controllers.set(job.taskId, controller);
    this.persist();
    this.onChange?.(job);
    return { job, signal: controller.signal };
  }

  public updateProgress(taskId: string, progress: number, statusMessage: string): void {
    const job = this.jobs.get(taskId);
    if (!job || job.status !== 'working') return;
    job.progress = Math.max(0, Math.min(100, progress));
    job.statusMessage = statusMessage;
    job.lastUpdatedAt = new Date().toISOString();
    this.persist();
    this.onChange?.(job);
  }

  public completeJob(taskId: string, result: Record<string, unknown>, statusMessage = 'Completed'): void {
    const job = this.jobs.get(taskId);
    if (!job || job.status === 'cancelled') return;
    job.status = 'completed';
    job.progress = 100;
    job.statusMessage = statusMessage;
    job.result = result;
    job.lastUpdatedAt = new Date().toISOString();
    this.controllers.delete(taskId);
    this.persist();
    this.onChange?.(job);
  }

  public failJob(taskId: string, message: string, code = -32000): void {
    const job = this.jobs.get(taskId);
    if (!job || job.status === 'cancelled') return;
    job.status = 'failed';
    job.statusMessage = message;
    job.error = { code, message };
    job.lastUpdatedAt = new Date().toISOString();
    this.controllers.delete(taskId);
    this.persist();
    this.onChange?.(job);
  }

  public cancelJob(taskId: string, callerId?: string): DurableJob | null {
    const job = this.jobs.get(taskId);
    if (!job) return null;
    if (callerId && job.callerId !== callerId && callerId !== 'local') {
      throw new Error('Forbidden: job belongs to a different caller');
    }
    if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
      return job;
    }
    this.controllers.get(taskId)?.abort();
    this.controllers.delete(taskId);
    job.status = 'cancelled';
    job.statusMessage = 'Cancelled by caller';
    job.lastUpdatedAt = new Date().toISOString();
    this.persist();
    this.onChange?.(job);
    return job;
  }

  public getJob(taskId: string, callerId?: string): DurableJob | null {
    const job = this.jobs.get(taskId) ?? null;
    if (!job) return null;
    if (callerId && job.callerId !== callerId && callerId !== 'local') {
      throw new Error('Forbidden: job belongs to a different caller');
    }
    return job;
  }

  public listJobs(callerId?: string): DurableJob[] {
    return Array.from(this.jobs.values())
      .filter((j) => !callerId || callerId === 'local' || j.callerId === callerId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}
