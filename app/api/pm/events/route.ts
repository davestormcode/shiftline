import { ensureSchema, getSql } from "../../../../db";
import { recordActivity } from "../../../../lib/activity";
import { londonInputToIso } from "../../../../lib/london-time";
import { hasPmSession } from "../../../../lib/pm-auth";
import { LiveShiftError, liveShiftFailure } from "../../../../lib/live-shift";
import { taskDescription, TrialInputError } from "../../../trial/model";

export const runtime = "nodejs";

type JobPriority = "high" | "normal" | "low";
type JobStatus = "needs_doing" | "blocked" | "done";

type EventRow = {
  id: string; name: string; pm_name: string; departure_at: Date | null;
  archived_at: Date | null; updated_at: Date; created_at: Date;
};
type JobRow = {
  id: string; event_id: string; title: string; details: string; priority: JobPriority;
  sort_order: number; assignee: string | null; done: boolean; status: JobStatus;
  blocked_reason: string; archived_at: Date | null; completed_by: string | null;
  completed_at: Date | null; updated_at: Date; created_at: Date;
};
type ActivityRow = {
  id: string; event_id: string; job_id: string | null; action: string; actor: string;
  description: string; metadata: Record<string, unknown>; created_at: Date;
};

const noStoreHeaders = { "Cache-Control": "private, no-store, max-age=0" };

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function priority(value: unknown): JobPriority { return value === "high" || value === "low" ? value : "normal"; }
function jobStatus(value: unknown, done = false): JobStatus {
  if (value === "blocked") return "blocked";
  if (value === "done" || done) return "done";
  return "needs_doing";
}
function text(value: unknown, maxLength: number) { return typeof value === "string" ? value.trim().slice(0, maxLength) : ""; }
async function requirePmSession() {
  if (await hasPmSession()) return null;
  return Response.json({ error: "Sign in to the PM area to continue." }, { status: 401, headers: noStoreHeaders });
}

function serialiseActivity(entry: ActivityRow) {
  return {
    id: entry.id, jobId: entry.job_id, action: entry.action, actor: entry.actor,
    description: entry.description, metadata: entry.metadata, createdAt: entry.created_at.toISOString(),
  };
}

async function readActivities(eventId: string, limit = 50, offset = 0) {
  const sql = getSql();
  const rows = await sql`
    SELECT id, event_id, job_id, action, actor, description, metadata, created_at
    FROM activity WHERE event_id = ${eventId}
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit} OFFSET ${offset}
  ` as ActivityRow[];
  return rows.map(serialiseActivity);
}

async function readManagedEvents() {
  await ensureSchema();
  const sql = getSql();
  const [eventRows, jobRows, activityRows] = await Promise.all([
    sql`SELECT id, name, pm_name, departure_at, archived_at, updated_at, created_at FROM events ORDER BY archived_at ASC NULLS FIRST, created_at DESC, id DESC`,
    sql`
      SELECT id, event_id, title, details, priority, sort_order, assignee, done, status,
        blocked_reason, archived_at, completed_by, completed_at, updated_at, created_at
      FROM jobs
      ORDER BY event_id ASC, archived_at ASC NULLS FIRST,
        CASE WHEN status = 'done' THEN 1 ELSE 0 END ASC,
        CASE WHEN status <> 'done' THEN sort_order END ASC,
        CASE WHEN status = 'done' THEN completed_at END DESC NULLS LAST,
        created_at ASC, id ASC
    `,
    sql`SELECT id, event_id, job_id, action, actor, description, metadata, created_at FROM activity ORDER BY created_at DESC, id DESC`,
  ]);
  const jobsByEvent = new Map<string, JobRow[]>();
  for (const job of jobRows as JobRow[]) {
    const jobs = jobsByEvent.get(job.event_id) ?? [];
    jobs.push(job);
    jobsByEvent.set(job.event_id, jobs);
  }
  const activityByEvent = new Map<string, ActivityRow[]>();
  for (const entry of activityRows as ActivityRow[]) {
    const entries = activityByEvent.get(entry.event_id) ?? [];
    entries.push(entry);
    activityByEvent.set(entry.event_id, entries);
  }
  return (eventRows as EventRow[]).map((event) => {
    const entries = activityByEvent.get(event.id) ?? [];
    return {
      id: event.id, name: event.name, pmName: event.pm_name,
      departureAt: event.departure_at?.toISOString() ?? null,
      archived: Boolean(event.archived_at), archivedAt: event.archived_at?.toISOString() ?? null,
      updatedAt: event.updated_at.toISOString(), createdAt: event.created_at.toISOString(),
      recentActivity: entries.slice(0, 6).map(serialiseActivity), activityCount: entries.length,
      jobs: (jobsByEvent.get(event.id) ?? []).map((job) => ({
        id: job.id, title: job.title, details: job.details, priority: priority(job.priority),
        sortOrder: job.sort_order, assignee: job.assignee, status: jobStatus(job.status, job.done),
        blockedReason: job.blocked_reason, archived: Boolean(job.archived_at),
        archivedAt: job.archived_at?.toISOString() ?? null, done: job.done || job.status === "done",
        completedBy: job.completed_by, completedAt: job.completed_at?.toISOString() ?? null,
        updatedAt: job.updated_at.toISOString(), createdAt: job.created_at.toISOString(),
      })),
    };
  });
}

async function eventExists(eventId: string) {
  const sql = getSql();
  const rows = await sql`SELECT id, name, pm_name, departure_at, archived_at, shift_revision FROM events WHERE id = ${eventId} LIMIT 1` as {
    id: string; name: string; pm_name: string; departure_at: Date | null; archived_at: Date | null; shift_revision: number;
  }[];
  return rows[0] ?? null;
}

export async function GET(request: Request) {
  const unauthorised = await requirePmSession();
  if (unauthorised) return unauthorised;
  try {
    await ensureSchema();
    const url = new URL(request.url);
    const activityEventId = text(url.searchParams.get("activityEventId"), 64);
    if (activityEventId) {
      if (!isUuid(activityEventId)) return Response.json({ error: "Choose a valid GIFF." }, { status: 400, headers: noStoreHeaders });
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 50));
      const offset = Math.max(0, Number(url.searchParams.get("offset")) || 0);
      return Response.json({ activity: await readActivities(activityEventId, limit, offset) }, { headers: noStoreHeaders });
    }
    return Response.json({ events: await readManagedEvents() }, { headers: noStoreHeaders });
  } catch (error) {
    console.error("Failed to read PM GIFFs", error);
    return Response.json({ error: "We couldn’t load the GIFFs. Please try again." }, { status: 500, headers: noStoreHeaders });
  }
}

export async function POST(request: Request) {
  const unauthorised = await requirePmSession();
  if (unauthorised) return unauthorised;
  try {
    const payload = (await request.json().catch(() => null)) as { name?: unknown; pmName?: unknown; departureAt?: unknown } | null;
    const name = text(payload?.name, 80);
    const pmName = text(payload?.pmName, 80);
    if (!name || !pmName) return Response.json({ error: "Add both a GIFF name and a PM name." }, { status: 400, headers: noStoreHeaders });
    let departureAt: string | null;
    try { departureAt = londonInputToIso(payload?.departureAt ?? null); }
    catch (reason) { return Response.json({ error: reason instanceof Error ? reason.message : "Choose a valid ready-by time." }, { status: 400, headers: noStoreHeaders }); }
    await ensureSchema();
    const sql = getSql();
    const id = crypto.randomUUID();
    await sql`INSERT INTO events (id, name, pm_name, departure_at, updated_at) VALUES (${id}, ${name}, ${pmName}, ${departureAt}, CURRENT_TIMESTAMP)`;
    await recordActivity(sql, { eventId: id, action: "giff_created", actor: "PM", description: `GIFF created: ${name}` });
    if (departureAt) await recordActivity(sql, { eventId: id, action: "departure_added", actor: "PM", description: "Ready-by time set", metadata: { departureAt } });
    const createdEvent = (await readManagedEvents()).find((event) => event.id === id);
    return Response.json({ createdEvent, announcement: `${name} created` }, { status: 201, headers: noStoreHeaders });
  } catch (error) {
    console.error("Failed to create PM GIFF", error);
    return Response.json({ error: "We couldn’t create that GIFF. Please try again." }, { status: 500, headers: noStoreHeaders });
  }
}

export async function PATCH(request: Request) {
  const unauthorised = await requirePmSession();
  if (unauthorised) return unauthorised;
  try {
    const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const action = text(payload?.action, 32) || "reorderJobs";
    const eventId = text(payload?.eventId, 64);
    if (!isUuid(eventId)) return Response.json({ error: "Choose a valid GIFF." }, { status: 400, headers: noStoreHeaders });
    await ensureSchema();
    const sql = getSql();
    const currentEvent = await eventExists(eventId);
    if (!currentEvent) return Response.json({ error: "That GIFF was not found." }, { status: 404, headers: noStoreHeaders });

    if (currentEvent.archived_at && action !== "restoreEvent" && action !== "archiveEvent") {
      return Response.json({ error: "Restore this GIFF before editing it." }, { status: 409, headers: noStoreHeaders });
    }
    async function updateJobs(query: ReturnType<typeof sql>) {
      const rows = await sql`
        WITH writing AS (
          UPDATE events SET updated_at = CURRENT_TIMESTAMP, shift_revision = shift_revision + 1
          WHERE id = ${eventId} AND shift_revision = ${currentEvent.shift_revision} AND archived_at IS NULL RETURNING id
        ), changed_jobs AS (${query})
        SELECT id FROM writing
      `;
      if (!rows.length) throw new LiveShiftError(409, "The job list changed. Refresh the PM view and try again.");
    }

    if (action === "reorderJobs") {
      const jobIds = Array.isArray(payload?.jobIds) ? payload.jobIds.filter((id): id is string => typeof id === "string") : [];
      if (jobIds.length === 0 || jobIds.some((id) => !isUuid(id)) || new Set(jobIds).size !== jobIds.length) {
        return Response.json({ error: "Choose a valid task order." }, { status: 400, headers: noStoreHeaders });
      }
      const eventJobs = await sql`SELECT id FROM jobs WHERE event_id = ${eventId} AND archived_at IS NULL` as { id: string }[];
      const submittedIds = new Set(jobIds);
      if (eventJobs.length !== jobIds.length || eventJobs.some((job) => !submittedIds.has(job.id))) {
        return Response.json({ error: "The task list changed. Refresh the PM view and try again." }, { status: 409, headers: noStoreHeaders });
      }
      await updateJobs(sql`
        WITH ordered_jobs AS (
          SELECT job_id::uuid, position - 1 AS sort_order
          FROM json_array_elements_text(${JSON.stringify(jobIds)}::json) WITH ORDINALITY AS input(job_id, position)
        )
        UPDATE jobs SET sort_order = ordered_jobs.sort_order, updated_at = CURRENT_TIMESTAMP
        FROM ordered_jobs, writing WHERE jobs.id = ordered_jobs.job_id AND jobs.event_id = writing.id
      `);
      await recordActivity(sql, { eventId, action: "tasks_reordered", actor: "PM", description: "Task running order changed" });
      return Response.json({ reorderedJobIds: jobIds, announcement: "Task running order saved" }, { headers: noStoreHeaders });
    }

    if (action === "updateEvent") {
      const name = text(payload?.name, 80);
      const pmName = text(payload?.pmName, 80);
      if (!name || !pmName) return Response.json({ error: "Add both a GIFF name and a PM name." }, { status: 400, headers: noStoreHeaders });
      let departureAt: string | null;
      try { departureAt = londonInputToIso(payload?.departureAt ?? null); }
      catch (reason) { return Response.json({ error: reason instanceof Error ? reason.message : "Choose a valid ready-by time." }, { status: 400, headers: noStoreHeaders }); }
      const saved = await sql`UPDATE events SET name = ${name}, pm_name = ${pmName}, departure_at = ${departureAt},
        shift_revision = shift_revision + 1, updated_at = CURRENT_TIMESTAMP WHERE id = ${eventId} AND archived_at IS NULL RETURNING id`;
      if (!saved.length) throw new LiveShiftError(409, "This GIFF is archived and read-only.");
      if (name !== currentEvent.name) await recordActivity(sql, { eventId, action: "giff_renamed", actor: "PM", description: `GIFF renamed from ${currentEvent.name} to ${name}` });
      if (pmName !== currentEvent.pm_name) await recordActivity(sql, { eventId, action: "pm_changed", actor: "PM", description: `Responsible PM changed to ${pmName}` });
      const oldDeparture = currentEvent.departure_at?.toISOString() ?? null;
      if (departureAt !== oldDeparture) {
        const departureAction = !departureAt ? "departure_cleared" : oldDeparture ? "departure_changed" : "departure_added";
        const departureDescription = !departureAt ? "Ready-by time cleared" : oldDeparture ? "Ready-by time changed" : "Ready-by time set";
        await recordActivity(sql, { eventId, action: departureAction, actor: "PM", description: departureDescription, metadata: { departureAt } });
      }
      return Response.json({ events: await readManagedEvents(), announcement: `${name} settings saved` }, { headers: noStoreHeaders });
    }

    if (action === "updateJob") {
      const jobId = text(payload?.jobId, 64);
      const title = text(payload?.title, 140);
      const assignee = text(payload?.assignee, 80);
      const updatedPriority = priority(payload?.priority);
      const updatedStatus = jobStatus(payload?.status);
      const blockedReason = updatedStatus === "blocked" ? text(payload?.blockedReason, 240) : "";
      if (!isUuid(jobId) || !title) return Response.json({ error: "Add a valid task title and state." }, { status: 400, headers: noStoreHeaders });
      const jobRows = await sql`SELECT id, title, details, status, blocked_reason FROM jobs WHERE id = ${jobId} AND event_id = ${eventId} AND archived_at IS NULL LIMIT 1` as Pick<JobRow, "id" | "title" | "details" | "status" | "blocked_reason">[];
      const currentJob = jobRows[0];
      if (!currentJob) return Response.json({ error: "That task was not found." }, { status: 404, headers: noStoreHeaders });
      const details = taskDescription(payload?.details, currentJob.details);
      if (updatedStatus === "done" && currentJob.status !== "done") {
        return Response.json({ error: "Complete the task from the crew board so the crew member’s name is recorded." }, { status: 400, headers: noStoreHeaders });
      }
      if (currentJob.status === "done") {
        await updateJobs(sql`
          UPDATE jobs SET title = ${title}, details = ${details}, priority = ${updatedPriority},
            assignee = ${assignee || null}, updated_at = CURRENT_TIMESTAMP
          FROM writing WHERE jobs.id = ${jobId} AND jobs.event_id = writing.id AND jobs.archived_at IS NULL
        `);
      } else {
        await updateJobs(sql`
          UPDATE jobs SET title = ${title}, details = ${details}, priority = ${updatedPriority}, assignee = ${assignee || null},
            status = ${updatedStatus}, done = FALSE, blocked_reason = ${blockedReason}, completed_by = NULL,
            completed_at = NULL, updated_at = CURRENT_TIMESTAMP
          FROM writing WHERE jobs.id = ${jobId} AND jobs.event_id = writing.id AND jobs.archived_at IS NULL
        `);
      }
      await recordActivity(sql, { eventId, jobId, action: "task_edited", actor: "PM", description: `Task edited: ${title}` });
      if (updatedStatus !== currentJob.status) {
        await recordActivity(sql, { eventId, jobId, action: updatedStatus === "blocked" ? "task_blocked" : "task_unblocked", actor: "PM", description: updatedStatus === "blocked" ? `Task blocked: ${title}${blockedReason ? ` — ${blockedReason}` : ""}` : `Returned to Needs doing: ${title}` });
      } else if (updatedStatus === "blocked" && blockedReason !== currentJob.blocked_reason) {
        await recordActivity(sql, { eventId, jobId, action: "blocked_reason_changed", actor: "PM", description: blockedReason ? `Blocked reason changed: ${title} — ${blockedReason}` : `Blocked reason cleared: ${title}` });
      }
      return Response.json({ events: await readManagedEvents(), announcement: `${title} saved` }, { headers: noStoreHeaders });
    }

    if (action === "archiveEvent" || action === "restoreEvent") {
      const archiving = action === "archiveEvent";
      await sql`UPDATE events SET archived_at = ${archiving ? new Date().toISOString() : null}, updated_at = CURRENT_TIMESTAMP,
        shift_revision = shift_revision + 1 WHERE id = ${eventId}`;
      await recordActivity(sql, { eventId, action: archiving ? "giff_archived" : "giff_restored", actor: "PM", description: archiving ? `GIFF archived: ${currentEvent.name}` : `GIFF restored: ${currentEvent.name}` });
      return Response.json({ events: await readManagedEvents(), announcement: `${currentEvent.name} ${archiving ? "archived" : "restored"}` }, { headers: noStoreHeaders });
    }

    if (action === "archiveJob" || action === "restoreJob") {
      const jobId = text(payload?.jobId, 64);
      if (!isUuid(jobId)) return Response.json({ error: "Choose a valid task." }, { status: 400, headers: noStoreHeaders });
      const rows = await sql`SELECT id, title FROM jobs WHERE id = ${jobId} AND event_id = ${eventId} LIMIT 1` as { id: string; title: string }[];
      const job = rows[0];
      if (!job) return Response.json({ error: "That task was not found." }, { status: 404, headers: noStoreHeaders });
      const archiving = action === "archiveJob";
      await updateJobs(sql`UPDATE jobs SET archived_at = ${archiving ? new Date().toISOString() : null}, updated_at = CURRENT_TIMESTAMP
        FROM writing WHERE jobs.id = ${jobId} AND jobs.event_id = writing.id`);
      await recordActivity(sql, { eventId, jobId, action: archiving ? "task_archived" : "task_restored", actor: "PM", description: `Task ${archiving ? "archived" : "restored"}: ${job.title}` });
      return Response.json({ events: await readManagedEvents(), announcement: `${job.title} ${archiving ? "archived" : "restored"}` }, { headers: noStoreHeaders });
    }

    return Response.json({ error: "Unknown PM action." }, { status: 400, headers: noStoreHeaders });
  } catch (error) {
    if (error instanceof LiveShiftError || error instanceof TrialInputError) return liveShiftFailure(error);
    console.error("Failed to update PM GIFF", error);
    return Response.json({ error: "We couldn’t save that change. Please try again." }, { status: 500, headers: noStoreHeaders });
  }
}

export async function DELETE(request: Request) {
  const unauthorised = await requirePmSession();
  if (unauthorised) return unauthorised;
  try {
    const payload = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    const eventId = text(payload?.eventId, 64);
    const jobId = text(payload?.jobId, 64);
    if (!isUuid(eventId)) return Response.json({ error: "Choose a valid GIFF." }, { status: 400, headers: noStoreHeaders });
    await ensureSchema();
    const sql = getSql();
    const currentEvent = await eventExists(eventId);
    if (!currentEvent) return Response.json({ error: "That GIFF was not found." }, { status: 404, headers: noStoreHeaders });

    if (jobId) {
      if (!isUuid(jobId)) return Response.json({ error: "Choose a valid task." }, { status: 400, headers: noStoreHeaders });
      const rows = await sql`DELETE FROM jobs WHERE id = ${jobId} AND event_id = ${eventId} AND archived_at IS NOT NULL RETURNING title` as { title: string }[];
      if (!rows[0]) return Response.json({ error: "Archive the task before permanently deleting it." }, { status: 409, headers: noStoreHeaders });
      await recordActivity(sql, { eventId, jobId, action: "task_deleted", actor: "PM", description: `Task permanently deleted: ${rows[0].title}` });
      return Response.json({ events: await readManagedEvents(), announcement: `${rows[0].title} permanently deleted` }, { headers: noStoreHeaders });
    }

    const confirmation = text(payload?.confirmation, 80);
    if (!currentEvent.archived_at) return Response.json({ error: "Archive the GIFF before permanently deleting it." }, { status: 409, headers: noStoreHeaders });
    if (confirmation !== currentEvent.name) return Response.json({ error: "Enter the full GIFF name to confirm permanent deletion." }, { status: 400, headers: noStoreHeaders });
    await sql`DELETE FROM events WHERE id = ${eventId}`;
    return Response.json({ deletedEventId: eventId, announcement: `${currentEvent.name} permanently deleted` }, { headers: noStoreHeaders });
  } catch (error) {
    console.error("Failed to permanently delete PM item", error);
    return Response.json({ error: "We couldn’t permanently delete that item. Please try again." }, { status: 500, headers: noStoreHeaders });
  }
}
