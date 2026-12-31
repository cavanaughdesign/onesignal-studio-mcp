import { useState } from 'react';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import type { StudioBridge } from '../lib/bridge';
import type { CampaignTask } from '../lib/types';

export function TasksView({
  bridge,
  tasks,
  onRefresh,
}: {
  bridge: StudioBridge;
  tasks: CampaignTask[];
  onRefresh: () => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<CampaignTask['priority']>('normal');
  const [dueDate, setDueDate] = useState('');
  const [notifyChannel, setNotifyChannel] = useState('push');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [error, setError] = useState<string | null>(null);

  const createTask = async () => {
    if (!title.trim()) return;
    setError(null);
    try {
      await bridge.callTool('create_campaign_task', {
        title: title.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        priority,
        ...(dueDate ? { dueDate } : {}),
        ...(notifyChannel ? { notifyChannel } : {}),
      });
      setTitle('');
      setDescription('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create task');
    }
  };

  const completeTask = async (id: string) => {
    try {
      await bridge.callTool('complete_campaign_task', { id });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to complete task');
    }
  };

  const deleteTask = async (id: string) => {
    try {
      await bridge.callTool('delete_campaign_task', { id });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete task');
    }
  };

  const filtered = statusFilter === 'all' ? tasks : tasks.filter((t) => t.status === statusFilter);

  return (
    <div className="os-split">
      <div className="os-card">
        <h3 className="os-card-title">New Campaign Launch Task</h3>
        <div className="os-field">
          <label>Title</label>
          <input
            className="os-input"
            placeholder="e.g. QA Black Friday push deep links"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <div className="os-field">
          <label>Notes / Checklist</label>
          <textarea
            className="os-textarea"
            placeholder="Details, target segment, approval notes..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <div className="os-grid">
          <div className="os-field">
            <label>Priority</label>
            <select
              className="os-select"
              value={priority}
              onChange={(e) => setPriority(e.target.value as CampaignTask['priority'])}
            >
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <div className="os-field">
            <label>Channel</label>
            <select className="os-select" value={notifyChannel} onChange={(e) => setNotifyChannel(e.target.value)}>
              <option value="push">Push</option>
              <option value="email">Email</option>
              <option value="sms">SMS</option>
              <option value="in_app">In-App</option>
            </select>
          </div>
          <div className="os-field">
            <label>Due Date</label>
            <input type="date" className="os-input" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
        </div>
        <div className="os-row">
          <button type="button" className="os-btn" onClick={() => void createTask()}>
            <Plus size={14} /> Add Task
          </button>
        </div>
        {error && <div className="os-alert err">{error}</div>}
      </div>

      <div className="os-card">
        <div className="os-card-header">
          <h3 className="os-card-title">Campaign Tasks ({filtered.length})</h3>
          <select
            className="os-select"
            style={{ width: 'auto' }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All</option>
            <option value="todo">To Do</option>
            <option value="in_progress">In Progress</option>
            <option value="done">Done</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <div style={{ color: 'var(--fg-3)' }}>No campaign tasks yet.</div>
        ) : (
          <table className="os-table">
            <thead>
              <tr>
                <th>Task</th>
                <th>Priority</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => (
                <tr key={t.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{t.title}</div>
                    {t.dueDate && <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>Due: {t.dueDate}</div>}
                  </td>
                  <td><span className="os-badge">{t.priority}</span></td>
                  <td>
                    <span className={`os-badge ${t.status === 'done' ? 'ok' : ''}`}>{t.status}</span>
                  </td>
                  <td className="os-row">
                    {t.status !== 'done' && (
                      <button
                        type="button"
                        className="os-btn os-btn-sm os-btn-ghost"
                        onClick={() => void completeTask(t.id)}
                        title="Complete"
                      >
                        <CheckCircle2 size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="os-btn os-btn-sm os-btn-ghost"
                      onClick={() => void deleteTask(t.id)}
                      title="Delete"
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
