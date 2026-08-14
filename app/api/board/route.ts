import { ensureSchema, getSql } from "../../../db";
import { recordActivity } from "../../../lib/activity";

export const runtime = "nodejs";

type JobPriority = "high" | "normal" | "low";
type JobStatus = "needs_doing" | "blocked" | "done";

type EventRow = {
  id: string;
  name: string;
  pm_name: string;
  departure_at: Date | null;
  archived_at: Date | null;
  updated_at: Date;
  created_at: Date;
};

type JobRow = {
  id: string;
  event_id: string;
  title: string;
  details: string;
  priority: JobPriority;
  sort_order: number;
  assignee: string | null;
  done: boolean;
  status: JobStatus;
  blocked_reason: string;
  completed_by: string | null;
  completed_at: Date | null;
  updated_at: Date;
  created_at: Date;
};

const eventLinkError = "That GIFF link isn’t available. Ask the project manager to share it again.";
const noStoreHeaders = { "Cache-Control": "private, no-store, max-age=0" };

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function text(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function priority(value: unknown): JobPriority {
  return value === "high" || value === "low" ? value : "normal";
}

function status(value: unknown, done: boolean): JobStatus {
  if (value === "blocked") return "blocked";
  if (value === "done" || done) return "done";
  return "needs_doing";
}

async function touchEvent(eventId: string) {
  const sql = getSql();
  await sql`UPDATE events SET updated_at = CURRENT_TIMESTAMP WHERE id = ${eventId}`;
}

async function readEvent(eventId: string) {
  await ensureSchema();
  const sql = getSql();
  const eventRows = await sql`
    SELECT id, name, pm_name, departure_at, archived_at, updated_at, created_at
    FROM events
    WHERE id = ${eventId}
    LIMIT 1
  `;
  const [event] = eventRows as EventRow[];
  if (!event) return null;

  const jobRows = await sql`
    SELECT id, event_id, title, details, priority, sort_order, assignee, done, status,
      blocked_reason, completed_by, completed_at, updated_at, created_at
    FROM jobs
    WHERE event_id = ${eventId} AND archived_at IS NULL
    ORDER BY
      CASE WHEN status = 'done' THEN 1 ELSE 0 END ASC,
      CASE WHEN status <> 'done' THEN sort_order END ASC,
      CASE WHEN status = 'done' THEN completed_at END DESC NULLS LAST,
      created_at ASC,
      id ASC
  `;
  const jobs = jobRows as JobRow[];

  return {
    id: event.id,
    name: event.name,
    pmName: event.pm_name,
    departureAt: event.departure_at?.toISOString() ?? null,
    archived: Boolean(event.archived_at),
    archivedAt: event.archived_at?.toISOString() ?? null,
    updatedAt: event.updated_at.toISOString(),
    createdAt: event.created_at.toISOString(),
    jobs: jobs.map((job) => ({
      id: job.id,
      title: job.title,
      details: job.details,
      priority: priority(job.priority),
      assignee: job.assignee,
      status: status(job.status, job.done),
      blockedReason: job.blocked_reason,
      done: job.done || job.status === "done",
      completedBy: job.completed_by,
      completedAt: job.completed_at?.toISOString() ?? null,
      updatedAt: job.updated_at.toISOString(),
      createdAt: job.created_at.toISOString(),
    })),
  };
}

export async function GET(request: Request) {
  try {
    const eventId = text(new URL(request.url).searchParams.get("eventId"), 64);
    if (!isUuid(eventId)) return Response.json({ error: eventLinkError }, { status: 404, headers: noStoreHeaders });
    const event = await readEvent(eventId);
    if (!event) return Response.json({ error: eventLinkError }, { status: 404, headers: noStoreHeaders });
    return Response.json({ event }, { headers: noStoreHeaders });
  } catch (error) {
    console.error("Failed to read event board", error);
    return Response.json({ error: "We couldn’t load the GIFF. Please try again." }, { status: 500, headers: noStoreHeaders });
  }
}

export async function POST(request: Request) {
  try {
    await ensureSchema();
    const sql = getSql();
    const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const action = text(payload?.action, 32);
    const eventId = text(payload?.eventId, 64);
    if (!isUuid(eventId)) return Response.json({ error: eventLinkError }, { status: 404, headers: noStoreHeaders });

    const eventRows = await sql`SELECT id, archived_at FROM events WHERE id = ${eventId} LIMIT 1` as { id: string; archived_at: Date | null }[];
    const currentEvent = eventRows[0];
    if (!currentEvent) return Response.json({ error: eventLinkError }, { status: 404, headers: noStoreHeaders });
    if (currentEvent.archived_at) {
      return Response.json({ error: "This GIFF is archived and is now read-only." }, { status: 409, headers: noStoreHeaders });
    }

    if (action === "createJob") {
      const title = text(payload?.title, 140);
      const details = text(payload?.details, 1200);
      const assignee = text(payload?.assignee, 80);
      const jobPriority = priority(payload?.priority);
      if (!title) return Response.json({ error: "Add a short task title." }, { status: 400, headers: noStoreHeaders });
      const jobId = crypto.randomUUID();
      await sql`
        INSERT INTO jobs (id, event_id, title, details, priority, sort_order, assignee, status, updated_at)
        VALUES (
          ${jobId}, ${eventId}, ${title}, ${details}, ${jobPriority},
          COALESCE((SELECT MAX(sort_order) + 1 FROM jobs WHERE event_id = ${eventId} AND archived_at IS NULL), 0),
          ${assignee || null}, 'needs_doing', CURRENT_TIMESTAMP
        )
      `;
      await touchEvent(eventId);
      await recordActivity(sql, { eventId, jobId, action: "task_created", actor: "Crew", description: `Task created: ${title}` });
      return Response.json({ event: await readEvent(eventId), announcement: `Task added: ${title}` }, { status: 201, headers: noStoreHeaders });
    }

    const jobId = text(payload?.jobId, 64);
    if (!isUuid(jobId)) return Response.json({ error: "Choose a valid task." }, { status: 400, headers: noStoreHeaders });
    const jobRows = await sql`
      SELECT id, title, status, done, blocked_reason, completed_by
      FROM jobs
      WHERE id = ${jobId} AND event_id = ${eventId} AND archived_at IS NULL
      LIMIT 1
    ` as { id: string; title: string; status: JobStatus; done: boolean; blocked_reason: string; completed_by: string | null }[];
    const job = jobRows[0];
    if (!job) return Response.json({ error: "That task does not belong to this GIFF." }, { status: 404, headers: noStoreHeaders });

    if (action === "completeJob") {
      const initials = text(payload?.initials, 4).toUpperCase();
      if (!/^[A-Z0-9]{1,4}$/.test(initials)) {
        return Response.json({ error: "Add 1–4 letters or numbers for your initials." }, { status: 400, headers: noStoreHeaders });
      }
      await sql`
        UPDATE jobs SET done = TRUE, status = 'done', blocked_reason = '', completed_by = ${initials},
          completed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${jobId} AND event_id = ${eventId} AND archived_at IS NULL
      `;
      await touchEvent(eventId);
      await recordActivity(sql, { eventId, jobId, action: "task_completed", actor: initials, description: `${initials} completed: ${job.title}` });
      return Response.json({ event: await readEvent(eventId), announcement: `${job.title} marked done by ${initials}` }, { headers: noStoreHeaders });
    }

    if (action === "reopenJob") {
      await sql`
        UPDATE jobs SET done = FALSE, status = 'needs_doing', blocked_reason = '', completed_by = NULL,
          completed_at = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${jobId} AND event_id = ${eventId} AND archived_at IS NULL
      `;
      await touchEvent(eventId);
      await recordActivity(sql, { eventId, jobId, action: "completion_undone", actor: job.completed_by || "Crew", description: `Completion undone: ${job.title}` });
      return Response.json({ event: await readEvent(eventId), announcement: `${job.title} returned to Needs doing` }, { headers: noStoreHeaders });
    }

    if (action === "blockJob") {
      const blockedReason = text(payload?.blockedReason, 240);
      await sql`
        UPDATE jobs SET done = FALSE, status = 'blocked', blocked_reason = ${blockedReason},
          completed_by = NULL, completed_at = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${jobId} AND event_id = ${eventId} AND archived_at IS NULL
      `;
      await touchEvent(eventId);
      await recordActivity(sql, {
        eventId, jobId, action: "task_blocked", actor: "Crew",
        description: blockedReason ? `Task blocked: ${job.title} — ${blockedReason}` : `Task blocked: ${job.title}`,
      });
      return Response.json({ event: await readEvent(eventId), announcement: `${job.title} marked blocked` }, { headers: noStoreHeaders });
    }

    if (action === "unblockJob") {
      await sql`
        UPDATE jobs SET done = FALSE, status = 'needs_doing', blocked_reason = '', updated_at = CURRENT_TIMESTAMP
        WHERE id = ${jobId} AND event_id = ${eventId} AND archived_at IS NULL
      `;
      await touchEvent(eventId);
      await recordActivity(sql, { eventId, jobId, action: "task_unblocked", actor: "Crew", description: `Returned to Needs doing: ${job.title}` });
      return Response.json({ event: await readEvent(eventId), announcement: `${job.title} returned to Needs doing` }, { headers: noStoreHeaders });
    }

    return Response.json({ error: "Unknown action." }, { status: 400, headers: noStoreHeaders });
  } catch (error) {
    console.error("Failed to update event board", error);
    return Response.json({ error: "That update didn’t stick. Please try again." }, { status: 500, headers: noStoreHeaders });
  }
}
