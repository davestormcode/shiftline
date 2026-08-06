import { ensureSchema, getSql } from "../../../../db";
import { hasPmSession } from "../../../../lib/pm-auth";

export const runtime = "nodejs";

type JobPriority = "high" | "normal" | "low";

type EventRow = {
  id: string;
  name: string;
  pm_name: string;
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
  completed_by: string | null;
  created_at: Date;
};

const noStoreHeaders = { "Cache-Control": "private, no-store, max-age=0" };

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function priority(value: string): JobPriority {
  return value === "high" || value === "low" ? value : "normal";
}

function text(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

async function requirePmSession() {
  if (await hasPmSession()) return null;
  return Response.json(
    { error: "Sign in to the PM area to continue." },
    { status: 401, headers: noStoreHeaders }
  );
}

async function readLiveEvents() {
  await ensureSchema();
  const sql = getSql();
  const [eventRows, jobRows] = await Promise.all([
    sql`
      SELECT id, name, pm_name, created_at
      FROM events
      ORDER BY created_at DESC, id DESC
    `,
    sql`
      SELECT id, event_id, title, details, priority, sort_order, assignee, done, completed_by, created_at
      FROM jobs
      ORDER BY
        event_id ASC,
        done ASC,
        CASE WHEN done = FALSE THEN sort_order END ASC,
        CASE WHEN done = TRUE THEN completed_at END DESC NULLS LAST,
        created_at ASC,
        id ASC
    `,
  ]);

  const jobsByEvent = new Map<string, JobRow[]>();
  for (const job of jobRows as JobRow[]) {
    const jobs = jobsByEvent.get(job.event_id) ?? [];
    jobs.push(job);
    jobsByEvent.set(job.event_id, jobs);
  }

  return (eventRows as EventRow[]).map((event) => ({
    id: event.id,
    name: event.name,
    pmName: event.pm_name,
    createdAt: event.created_at.toISOString(),
    jobs: (jobsByEvent.get(event.id) ?? []).map((job) => ({
      id: job.id,
      title: job.title,
      details: job.details,
      priority: priority(job.priority),
      assignee: job.assignee,
      done: job.done,
      completedBy: job.completed_by,
      createdAt: job.created_at.toISOString(),
    })),
  }));
}

export async function GET() {
  const unauthorised = await requirePmSession();
  if (unauthorised) return unauthorised;

  try {
    return Response.json(
      { events: await readLiveEvents() },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Failed to read PM live GIFFs", error);
    return Response.json(
      { error: "We couldn’t load the live GIFFs. Please try again." },
      { status: 500, headers: noStoreHeaders }
    );
  }
}

export async function POST(request: Request) {
  const unauthorised = await requirePmSession();
  if (unauthorised) return unauthorised;

  try {
    const payload = (await request.json().catch(() => null)) as {
      name?: unknown;
      pmName?: unknown;
    } | null;
    const name = text(payload?.name, 80);
    const pmName = text(payload?.pmName, 80);

    if (!name || !pmName) {
      return Response.json(
        { error: "Add both a GIFF name and a PM name." },
        { status: 400, headers: noStoreHeaders }
      );
    }

    await ensureSchema();
    const sql = getSql();
    const id = crypto.randomUUID();
    const createdRows = await sql`
      INSERT INTO events (id, name, pm_name)
      VALUES (${id}, ${name}, ${pmName})
      RETURNING id, name, pm_name, created_at
    `;
    const [createdEvent] = createdRows as EventRow[];

    return Response.json(
      {
        createdEvent: {
          id: createdEvent.id,
          name: createdEvent.name,
          pmName: createdEvent.pm_name,
          createdAt: createdEvent.created_at.toISOString(),
          jobs: [],
        },
      },
      { status: 201, headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Failed to create PM GIFF", error);
    return Response.json(
      { error: "We couldn’t create that GIFF. Please try again." },
      { status: 500, headers: noStoreHeaders }
    );
  }
}

export async function PATCH(request: Request) {
  const unauthorised = await requirePmSession();
  if (unauthorised) return unauthorised;

  try {
    const payload = (await request.json().catch(() => null)) as {
      eventId?: unknown;
      jobIds?: unknown;
    } | null;
    const eventId = typeof payload?.eventId === "string" ? payload.eventId : "";
    const jobIds = Array.isArray(payload?.jobIds)
      ? payload.jobIds.filter((jobId): jobId is string => typeof jobId === "string")
      : [];

    if (
      !isUuid(eventId) ||
      jobIds.length === 0 ||
      jobIds.some((jobId) => !isUuid(jobId)) ||
      new Set(jobIds).size !== jobIds.length
    ) {
      return Response.json(
        { error: "Choose a valid task order." },
        { status: 400, headers: noStoreHeaders }
      );
    }

    await ensureSchema();
    const sql = getSql();
    const eventJobs = await sql`SELECT id FROM jobs WHERE event_id = ${eventId}` as { id: string }[];
    const submittedIds = new Set(jobIds);
    if (
      eventJobs.length !== jobIds.length ||
      eventJobs.some((job) => !submittedIds.has(job.id))
    ) {
      return Response.json(
        { error: "The task list changed. Refresh the PM view and try again." },
        { status: 409, headers: noStoreHeaders }
      );
    }

    const updatedRows = await sql`
      WITH ordered_jobs AS (
        SELECT job_id::uuid, position - 1 AS sort_order
        FROM json_array_elements_text(${JSON.stringify(jobIds)}::json) WITH ORDINALITY AS input(job_id, position)
      )
      UPDATE jobs
      SET sort_order = ordered_jobs.sort_order
      FROM ordered_jobs
      WHERE jobs.id = ordered_jobs.job_id AND jobs.event_id = ${eventId}
      RETURNING jobs.id
    `;

    if (updatedRows.length !== jobIds.length) {
      return Response.json(
        { error: "The complete task order could not be saved." },
        { status: 409, headers: noStoreHeaders }
      );
    }

    return Response.json({ reorderedJobIds: jobIds }, { headers: noStoreHeaders });
  } catch (error) {
    console.error("Failed to reorder PM tasks", error);
    return Response.json(
      { error: "We couldn’t save that running order. Please try again." },
      { status: 500, headers: noStoreHeaders }
    );
  }
}

export async function DELETE(request: Request) {
  const unauthorised = await requirePmSession();
  if (unauthorised) return unauthorised;

  try {
    const payload = (await request.json().catch(() => null)) as {
      eventId?: unknown;
      jobId?: unknown;
    } | null;
    const eventId = typeof payload?.eventId === "string" ? payload.eventId : "";
    const deletingEvent = payload?.jobId === undefined || payload.jobId === null;
    const jobId = typeof payload?.jobId === "string" ? payload.jobId : "";

    if (!isUuid(eventId) || (!deletingEvent && !isUuid(jobId))) {
      return Response.json(
        { error: deletingEvent ? "Choose a valid GIFF to delete." : "Choose a valid task to delete." },
        { status: 400, headers: noStoreHeaders }
      );
    }

    await ensureSchema();
    const sql = getSql();

    if (deletingEvent) {
      const deletedRows = await sql`
        DELETE FROM events
        WHERE id = ${eventId}
        RETURNING id
      `;

      if (deletedRows.length === 0) {
        return Response.json(
          { error: "That GIFF was not found." },
          { status: 404, headers: noStoreHeaders }
        );
      }

      return Response.json({ deletedEventId: eventId }, { headers: noStoreHeaders });
    }

    const deletedRows = await sql`
      DELETE FROM jobs
      WHERE id = ${jobId} AND event_id = ${eventId}
      RETURNING id
    `;

    if (deletedRows.length === 0) {
      return Response.json(
        { error: "That task was not found in this GIFF." },
        { status: 404, headers: noStoreHeaders }
      );
    }

    return Response.json({ deletedJobId: jobId }, { headers: noStoreHeaders });
  } catch (error) {
    console.error("Failed to delete PM item", error);
    return Response.json(
      { error: "We couldn’t delete that item. Please try again." },
      { status: 500, headers: noStoreHeaders }
    );
  }
}
