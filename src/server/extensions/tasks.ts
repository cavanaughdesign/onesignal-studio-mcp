/**
 * MCP Tasks Extension (io.modelcontextprotocol/tasks) setup.
 * Uses @modelcontextprotocol/server/ext/tasks InMemoryTaskStore + TasksExtension.
 */

import { InMemoryTaskStore, TasksExtension } from '@modelcontextprotocol/server/ext/tasks';

export function createTasksExtension(): {
  taskStore: InMemoryTaskStore;
  tasksExtension: TasksExtension;
} {
  const taskStore = new InMemoryTaskStore();
  const tasksExtension = new TasksExtension(taskStore, {
    defaultTtlMs: 3_600_000,
    defaultPollIntervalMs: 1_500,
  });
  return { taskStore, tasksExtension };
}
