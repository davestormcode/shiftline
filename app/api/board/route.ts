import { ensureSchema, getSql } from "../../../db";

export const runtime = "nodejs";

type JobPriority = "high" | "normal" | "low";

type EventRow = {
  id: string;
  name: string;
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
  completed_at: Date | null;
  created_at: Date;
};

const eventLinkError = "That event link isn’t available. Ask the project manager to share it again.";

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function text(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function priority(value: unknown): JobPriority {
  return value === "high" || value === "low" ? value : "normal";
}

async function readEvent(eventId: string) {
  await ensureSchema();
  const sql = getSql();
  const eventRows = await sql`
    SELECT id, name, created_at
    FROM events
    WHERE id = ${eventId}
    LIMIT 1
  `;
  const [event] = eventRows as EventRow[];
  if (!event) return null;

  const jobRows = await sql`
    SELECT id, event_id, title, details, priority, sort_order, assignee, done, completed_by, completed_at, created_at
    FROM jobs
    WHERE event_id = ${eventId}
    ORDER BY
      done ASC,
      CASE WHEN done = FALSE THEN sort_order END ASC,
      CASE WHEN done = TRUE THEN completed_at END DESC NULLS LAST,
      created_at ASC,
      id ASC
  `;
  const jobs = jobRows as JobRow[];

  return {
    id: event.id,
    name: event.name,
    createdAt: event.created_at.toISOString(),
    jobs: jobs.map((job) => ({
      id: job.id,
      title: job.title,
      details: job.details,
      priority: priority(job.priority),
      assignee: job.assignee,
      done: job.done,
      completedBy: job.completed_by,
      completedAt: job.completed_at?.toISOString() ?? null,
      createdAt: job.created_at.toISOString(),
    })),
  };
}

export async function GET(request: Request) {
  try {
    const eventId = text(new URL(request.url).searchParams.get("eventId"), 64);
    if (!isUuid(eventId)) {
      return Response.json({ error: eventLinkError }, { status: 404 });
    }

    const event = await readEvent(eventId);
    if (!event) {
      return Response.json({ error: eventLinkError }, { status: 404 });
    }

    return Response.json(
      { event },
      { headers: { "Cache-Control": "private, no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("Failed to read event board", error);
    return Response.json(
      { error: "We couldn’t load the shift board. Please try again." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    await ensureSchema();
    const sql = getSql();
    const payload = (await request.json()) as Record<string, unknown>;
    const action = text(payload.action, 32);

    if (action === "createEvent") {
      const name = text(payload.name, 80);
      if (!name) {
        return Response.json({ error: "Give the event a name." }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await sql`INSERT INTO events (id, name) VALUES (${id}, ${name})`;
      return Response.json({ event: await readEvent(id) }, { status: 201 });
    }

    const eventId = text(payload.eventId, 64);
    if (!isUuid(eventId)) {
      return Response.json({ error: eventLinkError }, { status: 404 });
    }

    const eventRows = await sql`SELECT id FROM events WHERE id = ${eventId} LIMIT 1`;
    const [event] = eventRows as { id: string }[];
    if (!event) {
      return Response.json({ error: eventLinkError }, { status: 404 });
    }

    if (action === "createJob") {
      const title = text(payload.title, 140);
      const details = text(payload.details, 1200);
      const assignee = text(payload.assignee, 80);
      const jobPriority = priority(payload.priority);
      if (!title) {
        return Response.json({ error: "Add a short job title." }, { status: 400 });
      }
      await sql`
        INSERT INTO jobs (id, event_id, title, details, priority, sort_order, assignee)
        VALUES (
          ${crypto.randomUUID()},
          ${eventId},
          ${title},
          ${details},
          ${jobPriority},
          COALESCE((SELECT MAX(sort_order) + 1 FROM jobs WHERE event_id = ${eventId}), 0),
          ${assignee || null}
        )
      `;
      return Response.json({ event: await readEvent(eventId) }, { status: 201 });
    }

    if (action === "completeJob") {
      const jobId = text(payload.jobId, 64);
      const initials = text(payload.initials, 4).toUpperCase();
      if (!isUuid(jobId) || !/^[A-Z0-9]{1,4}$/.test(initials)) {
        return Response.json(
          { error: "Add 1–4 letters or numbers for your initials." },
          { status: 400 }
        );
      }
      const updatedRows = await sql`
        UPDATE jobs
        SET done = TRUE, completed_by = ${initials}, completed_at = CURRENT_TIMESTAMP
        WHERE id = ${jobId} AND event_id = ${eventId}
        RETURNING id
      `;
      if (updatedRows.length === 0) {
        return Response.json({ error: "That job does not belong to this event." }, { status: 404 });
      }
      return Response.json({ event: await readEvent(eventId) });
    }

    if (action === "reopenJob") {
      const jobId = text(payload.jobId, 64);
      if (!isUuid(jobId)) {
        return Response.json({ error: "Choose a job to reopen." }, { status: 400 });
      }
      const updatedRows = await sql`
        UPDATE jobs
        SET done = FALSE, completed_by = NULL, completed_at = NULL
        WHERE id = ${jobId} AND event_id = ${eventId}
        RETURNING id
      `;
      if (updatedRows.length === 0) {
        return Response.json({ error: "That job does not belong to this event." }, { status: 404 });
      }
      return Response.json({ event: await readEvent(eventId) });
    }

    return Response.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    console.error("Failed to update event board", error);
    return Response.json(
      { error: "That update didn’t stick. Please try again." },
      { status: 500 }
    );
  }
}
