import "server-only";

import type { NeonQueryFunction } from "@neondatabase/serverless";

export async function recordActivity(
  sql: NeonQueryFunction<false, false>,
  entry: {
    eventId: string;
    jobId?: string | null;
    action: string;
    actor?: string;
    description: string;
    metadata?: Record<string, unknown>;
  }
) {
  await sql`
    INSERT INTO activity (id, event_id, job_id, action, actor, description, metadata)
    VALUES (
      ${crypto.randomUUID()},
      ${entry.eventId},
      ${entry.jobId ?? null},
      ${entry.action},
      ${entry.actor || "Crew"},
      ${entry.description},
      ${JSON.stringify(entry.metadata ?? {})}::jsonb
    )
  `;
}
