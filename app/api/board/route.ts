import { ensureSchema, getSql } from "../../../db";
import { changeLiveShift, liveShiftFailure } from "../../../lib/live-shift";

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

// Older crew packs and already-open screens can still submit a completion.
export async function POST(request: Request) {
  try {
    const payload = await request.json().catch(() => null);
    if (payload?.action !== "completeJob") {
      return Response.json({ error: "Open the event PM page to change the plan." }, { status: 403, headers: noStoreHeaders });
    }
    const eventId = text(payload.eventId, 64);
    const jobId = text(payload.jobId, 64);
    if (!isUuid(eventId) || !isUuid(jobId)) {
      return Response.json({ error: "Choose a valid GIFF and task." }, { status: 400, headers: noStoreHeaders });
    }
    // Older open pages supplied neither a task version nor a board revision.
    // They may finish untouched work, but cannot replay a completion after a PM reopens it.
    let revision = payload.revision;
    if (revision === undefined) {
      await ensureSchema();
      const [job] = await getSql()`
        SELECT e.shift_revision, j.done OR j.status = 'done' AS done,
          EXISTS (SELECT 1 FROM activity a WHERE a.event_id=e.id AND a.job_id=j.id
            AND a.action IN ('task_completed', 'completion_undone')) AS previously_completed
        FROM events e JOIN jobs j ON j.event_id=e.id WHERE e.id=${eventId} AND j.id=${jobId}
      `;
      if (!job) return Response.json({ error: eventLinkError }, { status: 404, headers: noStoreHeaders });
      if (payload.taskVersion === undefined && !job.done && job.previously_completed) {
        return Response.json({ error: "Refresh the crew page to confirm this reopened job." }, { status: 409, headers: noStoreHeaders });
      }
      revision = job.shift_revision;
    }
    await changeLiveShift(eventId, { type: "complete", id: jobId, completedBy: payload.completedBy ?? payload.initials, taskVersion: payload.taskVersion }, revision);
    return Response.json({ event: await readEvent(eventId), announcement: "Task marked done." }, { headers: noStoreHeaders });
  } catch (error) { return liveShiftFailure(error); }
}
