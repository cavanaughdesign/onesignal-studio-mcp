/**
 * Confirmation & Elicitation Boundary Service.
 *
 * Uses MCP v2 `inputRequired` + `createRequestStateCodec` when the client
 * declares `elicitation.form`, and falls back to an HMAC-bound short-lived
 * `confirmationToken` (preview -> commit) for clients without elicitation.
 */

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  acceptedContent,
  createRequestStateCodec,
  inputRequired,
  inputResponse,
  type InputRequiredResult,
} from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

const ENV_STATE_SECRET = process.env.ONESIGNAL_STATE_SECRET?.trim();
const STATE_SECRET: Buffer =
  ENV_STATE_SECRET && ENV_STATE_SECRET.length >= 32
    ? createHash('sha256').update(ENV_STATE_SECRET, 'utf8').digest()
    : randomBytes(32);

export const confirmationStateCodec = createRequestStateCodec<{
  action: string;
  digest: string;
  expiresAt: number;
}>({
  key: STATE_SECRET,
  ttlSeconds: 120,
});

const confirmSchema = z.object({
  confirm: z.boolean().describe('Set true to confirm executing this action'),
  reason: z.string().max(200).optional().describe('Optional audit note'),
});

export function canonicalDigest(action: string, target: Record<string, unknown>): string {
  const sortedTarget = Object.fromEntries(
    Object.entries(target).sort(([a], [b]) => a.localeCompare(b))
  );
  const canonical = JSON.stringify({ action, target: sortedTarget });
  return createHmac('sha256', STATE_SECRET).update(canonical).digest('hex').slice(0, 24);
}

export function issueConfirmationToken(action: string, target: Record<string, unknown>, ttlMs = 120_000): string {
  const expiresAt = Date.now() + ttlMs;
  const digest = canonicalDigest(action, target);
  const payload = `${action}|${digest}|${expiresAt}`;
  const sig = createHmac('sha256', STATE_SECRET).update(payload).digest('base64url');
  return Buffer.from(`${payload}|${sig}`, 'utf8').toString('base64url');
}

export function verifyConfirmationToken(
  token: string,
  action: string,
  target: Record<string, unknown>
): boolean {
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split('|');
    if (parts.length !== 4) return false;
    const [tokAction, tokDigest, tokExpStr, tokSig] = parts;
    if (!tokAction || !tokDigest || !tokExpStr || !tokSig) return false;
    if (tokAction !== action) return false;
    if (Date.now() > Number(tokExpStr)) return false;
    if (tokDigest !== canonicalDigest(action, target)) return false;

    const expectedSig = createHmac('sha256', STATE_SECRET)
      .update(`${tokAction}|${tokDigest}|${tokExpStr}`)
      .digest('base64url');
    const a = Buffer.from(tokSig);
    const b = Buffer.from(expectedSig);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export interface ConfirmationCheckResult {
  proceed: boolean;
  elicitResult?: InputRequiredResult;
  fallbackPreview?: {
    confirmationRequired: true;
    action: string;
    summary: string;
    confirmationToken: string;
    expiresInSeconds: number;
  };
  declinedReason?: string;
}

/**
 * Checks confirmation for destructive or high-blast-radius actions.
 * Supports:
 *   1. Direct `confirmationToken` (from 2-step preview->commit flow)
 *   2. 2026-07-28 `inputResponses` via `inputRequired.elicit(...)`
 */
export async function checkActionConfirmation(options: {
  action: string;
  summary: string;
  target: Record<string, unknown>;
  confirmationToken?: string;
  skipConfirmation?: boolean;
  extra?: Record<string, unknown>;
}): Promise<ConfirmationCheckResult> {
  if (options.skipConfirmation) {
    return { proceed: true };
  }
  if (options.confirmationToken && verifyConfirmationToken(options.confirmationToken, options.action, options.target)) {
    return { proceed: true };
  }

  const extra = options.extra as
    | {
        clientCapabilities?: { elicitation?: { form?: unknown } | Record<string, unknown> };
        inputResponses?: Record<string, unknown>;
        requestState?: string;
      }
    | undefined;

  const hasFormElicitation = Boolean(extra?.clientCapabilities?.elicitation);

  if (hasFormElicitation) {
    if (extra?.inputResponses) {
      const resp = inputResponse(extra.inputResponses as any, 'confirmAction');
      if (resp.kind === 'elicit') {
        if (resp.action === 'decline' || resp.action === 'cancel') {
          return { proceed: false, declinedReason: `Action cancelled (${resp.action}).` };
        }
        if (resp.action === 'accept') {
          const parsed = acceptedContent(extra.inputResponses as any, 'confirmAction', confirmSchema);
          if (parsed?.confirm === true) {
            return { proceed: true };
          }
          return { proceed: false, declinedReason: 'Action not confirmed (confirm=false).' };
        }
      }
    }

    const stateToken = await confirmationStateCodec.mint({
      action: options.action,
      digest: canonicalDigest(options.action, options.target),
      expiresAt: Date.now() + 120_000,
    });

    return {
      proceed: false,
      elicitResult: inputRequired({
        requestState: stateToken,
        inputRequests: {
          confirmAction: inputRequired.elicit({
            message: `${options.summary}\n\nConfirm executing "${options.action}"?`,
            requestedSchema: confirmSchema,
          }),
        },
      }),
    };
  }

  const token = issueConfirmationToken(options.action, options.target);
  return {
    proceed: false,
    fallbackPreview: {
      confirmationRequired: true,
      action: options.action,
      summary: options.summary,
      confirmationToken: token,
      expiresInSeconds: 120,
    },
  };
}
