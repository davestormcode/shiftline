import "server-only";

import { createHash } from "node:crypto";
import { ensureSchema, getSql } from "../db";

const windowMinutes = 10;
const maximumFailures = 5;

export function loginIdentifier(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const address = forwarded || request.headers.get("x-real-ip") || "unknown";
  return createHash("sha256").update(`storm-giff:${address}`).digest("hex");
}

export async function readLoginLimit(identifierHash: string) {
  await ensureSchema();
  const sql = getSql();
  const rows = await sql`
    SELECT failed_attempts, window_started_at, locked_until
    FROM pm_login_attempts
    WHERE identifier_hash = ${identifierHash}
  ` as { failed_attempts: number; window_started_at: Date; locked_until: Date | null }[];
  const current = rows[0];
  if (!current?.locked_until || current.locked_until.getTime() <= Date.now()) return { locked: false, retryAfterSeconds: 0 };
  return { locked: true, retryAfterSeconds: Math.max(1, Math.ceil((current.locked_until.getTime() - Date.now()) / 1000)) };
}

export async function recordLoginFailure(identifierHash: string) {
  await ensureSchema();
  const sql = getSql();
  const rows = await sql`
    INSERT INTO pm_login_attempts (identifier_hash, failed_attempts, window_started_at, updated_at)
    VALUES (${identifierHash}, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT (identifier_hash) DO UPDATE SET
      failed_attempts = CASE
        WHEN pm_login_attempts.window_started_at < CURRENT_TIMESTAMP - INTERVAL '10 minutes' THEN 1
        ELSE pm_login_attempts.failed_attempts + 1
      END,
      window_started_at = CASE
        WHEN pm_login_attempts.window_started_at < CURRENT_TIMESTAMP - INTERVAL '10 minutes' THEN CURRENT_TIMESTAMP
        ELSE pm_login_attempts.window_started_at
      END,
      locked_until = CASE
        WHEN (CASE WHEN pm_login_attempts.window_started_at < CURRENT_TIMESTAMP - INTERVAL '10 minutes' THEN 1 ELSE pm_login_attempts.failed_attempts + 1 END) >= ${maximumFailures}
          THEN CURRENT_TIMESTAMP + INTERVAL '10 minutes'
        ELSE NULL
      END,
      updated_at = CURRENT_TIMESTAMP
    RETURNING failed_attempts, locked_until
  ` as { failed_attempts: number; locked_until: Date | null }[];
  const current = rows[0];
  return {
    locked: Boolean(current?.locked_until),
    retryAfterSeconds: current?.locked_until ? Math.max(1, Math.ceil((current.locked_until.getTime() - Date.now()) / 1000)) : 0,
    attemptsRemaining: Math.max(0, maximumFailures - (current?.failed_attempts ?? 0)),
  };
}

export async function clearLoginFailures(identifierHash: string) {
  await ensureSchema();
  const sql = getSql();
  await sql`DELETE FROM pm_login_attempts WHERE identifier_hash = ${identifierHash}`;
}

export const pmLoginWindowMinutes = windowMinutes;
