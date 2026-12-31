export type StudioTab =
  | 'overview'
  | 'composer'
  | 'messages'
  | 'audience'
  | 'templates'
  | 'journeys'
  | 'analytics'
  | 'tasks'
  | 'vault';

export interface PublicAppProfile {
  key: string;
  name: string;
  appId: string;
  hasRestKey: boolean;
  maskedRestKey: string;
  source: 'env' | 'vault';
  isCurrent: boolean;
}

export interface DurableJob {
  taskId: string;
  kind: 'export_subscriptions' | 'export_events' | 'batch_operation';
  appKey: string;
  status: 'working' | 'input_required' | 'completed' | 'failed' | 'cancelled';
  statusMessage?: string;
  progress?: number;
  createdAt: string;
  lastUpdatedAt: string;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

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

export interface CampaignTask {
  id: string;
  title: string;
  description?: string;
  status: 'todo' | 'in_progress' | 'blocked' | 'done' | 'archived';
  priority: 'low' | 'normal' | 'high' | 'urgent';
  dueDate?: string;
  assignee?: string;
  tags: string[];
  scheduleCron?: string;
  notifyChannel?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StudioBootstrapPayload {
  currentAppKey: string | null;
  apps: PublicAppProfile[];
  orgKeyConfigured: boolean;
  maskedOrgKey: string;
  standaloneUrl: string;
  jobs?: DurableJob[];
  drafts?: SavedDraft[];
  segmentPresets?: SegmentPreset[];
  activityLog?: ActivityEntry[];
  campaignTasks?: CampaignTask[];
}
