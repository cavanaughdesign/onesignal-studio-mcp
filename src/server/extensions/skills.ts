/**
 * Skills over MCP (io.modelcontextprotocol/skills) catalog loader.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadSkills } from '@modelcontextprotocol/server/ext/skills/node';
import type { ServerRuntimeConfig } from '../config/env.js';

export type LoadedSkillCatalog = Awaited<ReturnType<typeof loadSkills>>;

export async function initSkillCatalog(config: ServerRuntimeConfig): Promise<LoadedSkillCatalog | null> {
  const skillsDir = join(config.packageRoot, 'skills');
  if (!existsSync(skillsDir)) {
    console.error(`[onesignal-mcp] Skills directory not found at ${skillsDir}`);
    return null;
  }
  try {
    return await loadSkills(skillsDir, { strict: true });
  } catch (err) {
    console.error('[onesignal-mcp] Failed to load skills catalog:', err instanceof Error ? err.message : err);
    return null;
  }
}
