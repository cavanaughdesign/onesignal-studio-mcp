/**
 * Server configuration, data directory resolution, and safe environment loading.
 * Never logs raw secrets or writes anything to stdout.
 */

import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export const PACKAGE_ROOT = resolve(__dirname, '..', '..', '..');

let envLoaded = false;

export function loadEnvOnce(): void {
  if (envLoaded) return;
  envLoaded = true;
  const candidates = [
    resolve(process.cwd(), '.env'),
    resolve(PACKAGE_ROOT, '.env'),
    resolve(PACKAGE_ROOT, 'onesignal-mcp-master', '.env'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      dotenv.config({ path: candidate, quiet: true });
      break;
    }
  }
}

export function resolveDataDir(argv: string[] = process.argv): string {
  loadEnvOnce();
  const argFlag = argv.find((a) => a.startsWith('--data-dir='));
  const raw =
    (argFlag ? argFlag.slice('--data-dir='.length) : undefined) ||
    process.env.ONESIGNAL_DATA_DIR ||
    resolve(PACKAGE_ROOT, '.onesignal-data');

  const resolved = resolve(raw);
  if (!existsSync(resolved)) {
    mkdirSync(resolved, { recursive: true });
  }
  return resolved;
}

export interface ServerRuntimeConfig {
  packageRoot: string;
  dataDir: string;
  httpPort: number;
  standalonePort: number;
  bearerToken: string | null;
  studioHtmlOverride: string | null;
  logLevel: string;
}

export function getRuntimeConfig(argv: string[] = process.argv): ServerRuntimeConfig {
  loadEnvOnce();
  const httpPort = Number.parseInt(process.env.ONESIGNAL_MCP_PORT || '8790', 10);
  const standalonePort = Number.parseInt(process.env.ONESIGNAL_STANDALONE_PORT || '8791', 10);
  const validPort = (raw: number, fallback: number) =>
    Number.isInteger(raw) && raw >= 1 && raw <= 65535 ? raw : fallback;

  return {
    packageRoot: PACKAGE_ROOT,
    dataDir: resolveDataDir(argv),
    httpPort: validPort(httpPort, 8790),
    standalonePort: validPort(standalonePort, 8791),
    bearerToken: process.env.ONESIGNAL_MCP_BEARER_TOKEN?.trim() || null,
    studioHtmlOverride: process.env.ONESIGNAL_STUDIO_HTML?.trim() || null,
    logLevel: (process.env.LOG_LEVEL || 'info').toLowerCase(),
  };
}

export function redactSecret(value: string | undefined | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (trimmed.length <= 8) return '••••';
  return `${trimmed.slice(0, 6)}••••${trimmed.slice(-4)}`;
}
