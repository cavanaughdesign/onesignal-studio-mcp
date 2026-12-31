/**
 * Local Studio Store (<dataDir>/studio-store.json).
 *
 * Persists:
 *   - Saved Campaign Drafts / Favorite Templates
 *   - Segment Filter Presets
 *   - Local Activity Audit Log
 *   - Campaign Launch Tasks & Task Templates
 */

import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export interface SavedDraft {
  id: string;
  name: string;
  channel: 'push' | 'email' | 'sms';
  title: string;
  body: string;
  segments: string[];
  url?: string;
  favorite: boolean;
  createdAt: string;
}

export interface SegmentPreset {
  id: string;
  name: string;
  description?: string;
  filters: Record<string, unknown>[];
  createdAt: string;
}

export interface ActivityEntry {
  id: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  summary: string;
  createdAt: string;
}

export type CampaignTaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done' | 'archived';
export type CampaignTaskPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface CampaignTaskEvent {
  id: string;
  type: string;
  message: string;
  createdAt: string;
}

export interface CampaignTask {
  id: string;
  title: string;
  description?: string;
  status: CampaignTaskStatus;
  priority: CampaignTaskPriority;
  dueDate?: string;
  assignee?: string;
  tags: string[];
  scheduleCron?: string;
  notifyChannel?: string;
  events: CampaignTaskEvent[];
  createdAt: string;
  updatedAt: string;
}

interface StoreDiskData {
  version: 1;
  drafts: SavedDraft[];
  segmentPresets: SegmentPreset[];
  activityLog: ActivityEntry[];
  campaignTasks: CampaignTask[];
}

export class LocalStudioStore {
  private readonly storePath: string;
  private data: StoreDiskData = {
    version: 1,
    drafts: [],
    segmentPresets: [],
    activityLog: [],
    campaignTasks: [],
  };

  constructor(dataDir: string) {
    this.storePath = join(dataDir, 'studio-store.json');
    this.load();
  }

  private load(): void {
    if (!existsSync(this.storePath)) return;
    try {
      const parsed = JSON.parse(readFileSync(this.storePath, 'utf8')) as Partial<StoreDiskData>;
      this.data = {
        version: 1,
        drafts: Array.isArray(parsed.drafts) ? parsed.drafts : [],
        segmentPresets: Array.isArray(parsed.segmentPresets) ? parsed.segmentPresets : [],
        activityLog: Array.isArray(parsed.activityLog) ? parsed.activityLog : [],
        campaignTasks: Array.isArray(parsed.campaignTasks) ? parsed.campaignTasks : [],
      };
    } catch {
      console.error(`[onesignal-mcp] Failed to parse local store at ${this.storePath}`);
    }
  }

  private persist(): void {
    try {
      const tmpPath = `${this.storePath}.tmp`;
      writeFileSync(tmpPath, JSON.stringify(this.data, null, 2), 'utf8');
      renameSync(tmpPath, this.storePath);
    } catch (err) {
      console.error('[onesignal-mcp] Failed to persist local store:', err);
    }
  }

  // ── Drafts ──
  public listDrafts(): SavedDraft[] {
    return [...this.data.drafts].sort((a, b) => Number(b.favorite) - Number(a.favorite) || b.createdAt.localeCompare(a.createdAt));
  }

  public saveDraft(input: Omit<SavedDraft, 'id' | 'createdAt'> & { id?: string }): SavedDraft {
    const existingIdx = input.id ? this.data.drafts.findIndex((d) => d.id === input.id) : -1;
    const record: SavedDraft = {
      id: input.id || `draft_${randomUUID().slice(0, 8)}`,
      name: input.name,
      channel: input.channel,
      title: input.title,
      body: input.body,
      segments: input.segments,
      url: input.url,
      favorite: input.favorite,
      createdAt: existingIdx >= 0 ? this.data.drafts[existingIdx]!.createdAt : new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      this.data.drafts[existingIdx] = record;
    } else {
      this.data.drafts.unshift(record);
    }
    this.logActivity('save_draft', 'draft', record.id, `Saved draft "${record.name}"`);
    this.persist();
    return record;
  }

  public deleteDraft(id: string): boolean {
    const before = this.data.drafts.length;
    this.data.drafts = this.data.drafts.filter((d) => d.id !== id);
    if (this.data.drafts.length === before) return false;
    this.persist();
    return true;
  }

  // ── Segment Presets ──
  public listSegmentPresets(): SegmentPreset[] {
    return [...this.data.segmentPresets];
  }

  public saveSegmentPreset(input: { name: string; description?: string; filters: Record<string, unknown>[] }): SegmentPreset {
    const existingIdx = this.data.segmentPresets.findIndex((p) => p.name.toLowerCase() === input.name.toLowerCase());
    const preset: SegmentPreset = {
      id: existingIdx >= 0 ? this.data.segmentPresets[existingIdx]!.id : `segp_${randomUUID().slice(0, 8)}`,
      name: input.name,
      description: input.description,
      filters: input.filters,
      createdAt: existingIdx >= 0 ? this.data.segmentPresets[existingIdx]!.createdAt : new Date().toISOString(),
    };
    if (existingIdx >= 0) {
      this.data.segmentPresets[existingIdx] = preset;
    } else {
      this.data.segmentPresets.unshift(preset);
    }
    this.logActivity('save_segment_preset', 'segment_preset', preset.id, `Saved segment preset "${preset.name}"`);
    this.persist();
    return preset;
  }

  public deleteSegmentPreset(id: string): boolean {
    const before = this.data.segmentPresets.length;
    this.data.segmentPresets = this.data.segmentPresets.filter((p) => p.id !== id);
    if (this.data.segmentPresets.length === before) return false;
    this.persist();
    return true;
  }

  // ── Activity Log ──
  public logActivity(action: string, resourceType: string, resourceId: string | undefined, summary: string): void {
    this.data.activityLog.unshift({
      id: `act_${randomUUID().slice(0, 8)}`,
      action,
      resourceType,
      resourceId,
      summary,
      createdAt: new Date().toISOString(),
    });
    if (this.data.activityLog.length > 200) {
      this.data.activityLog = this.data.activityLog.slice(0, 200);
    }
    this.persist();
  }

  public listActivity(limit = 50): ActivityEntry[] {
    return this.data.activityLog.slice(0, limit);
  }

  // ── Campaign Tasks ──
  public listTasks(filter?: { status?: CampaignTaskStatus; priority?: CampaignTaskPriority; tag?: string }): CampaignTask[] {
    return this.data.campaignTasks.filter((t) => {
      if (filter?.status && t.status !== filter.status) return false;
      if (filter?.priority && t.priority !== filter.priority) return false;
      if (filter?.tag && !t.tags.includes(filter.tag)) return false;
      return true;
    });
  }

  public getTask(id: string): CampaignTask | null {
    return this.data.campaignTasks.find((t) => t.id === id) ?? null;
  }

  public createTask(input: {
    title: string;
    description?: string;
    status?: CampaignTaskStatus;
    priority?: CampaignTaskPriority;
    dueDate?: string;
    assignee?: string;
    tags?: string[];
    scheduleCron?: string;
    notifyChannel?: string;
  }): CampaignTask {
    const now = new Date().toISOString();
    const task: CampaignTask = {
      id: `task_${randomUUID().slice(0, 8)}`,
      title: input.title,
      description: input.description,
      status: input.status ?? 'todo',
      priority: input.priority ?? 'normal',
      dueDate: input.dueDate,
      assignee: input.assignee,
      tags: input.tags ?? [],
      scheduleCron: input.scheduleCron,
      notifyChannel: input.notifyChannel,
      events: [{ id: `ev_${randomUUID().slice(0, 6)}`, type: 'created', message: 'Task created', createdAt: now }],
      createdAt: now,
      updatedAt: now,
    };
    this.data.campaignTasks.unshift(task);
    this.logActivity('create_task', 'campaign_task', task.id, `Created task "${task.title}"`);
    this.persist();
    return task;
  }

  public updateTask(
    id: string,
    patch: Partial<Omit<CampaignTask, 'id' | 'createdAt' | 'events'>>
  ): CampaignTask | null {
    const task = this.data.campaignTasks.find((t) => t.id === id);
    if (!task) return null;
    Object.assign(task, patch, { updatedAt: new Date().toISOString() });
    task.events.unshift({
      id: `ev_${randomUUID().slice(0, 6)}`,
      type: 'updated',
      message: `Updated (${Object.keys(patch).join(', ')})`,
      createdAt: task.updatedAt,
    });
    this.persist();
    return task;
  }

  public addTaskEvent(id: string, type: string, message: string): CampaignTask | null {
    const task = this.data.campaignTasks.find((t) => t.id === id);
    if (!task) return null;
    const now = new Date().toISOString();
    task.events.unshift({ id: `ev_${randomUUID().slice(0, 6)}`, type, message, createdAt: now });
    task.updatedAt = now;
    this.persist();
    return task;
  }

  public deleteTask(id: string): boolean {
    const before = this.data.campaignTasks.length;
    this.data.campaignTasks = this.data.campaignTasks.filter((t) => t.id !== id);
    if (this.data.campaignTasks.length === before) return false;
    this.persist();
    return true;
  }
}
