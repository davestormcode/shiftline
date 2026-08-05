import { ensureSchema, getD1 } from "../../../db";

type EventRow = {
  id: string;
  name: string;
  created_at: string;
};

type JobRow = {
  id: string;
  event_id: string;
  title: string;
  details: string;
  done: number;
  completed_by: string | null;
  completed_at: string | null;
  created_at: string;
};

async function readBoard() {
  await ensureSchema();
  const db = getD1();
  const [eventResult, jobResult] = await db.batch([
    db.prepare(
      "SELECT id, name, created_at FROM events ORDER BY created_at DESC, rowid DESC"
    ),
    db.prepare(
      "SELECT id, event_id, title, details, done, completed_by, completed_at, created_at FROM jobs ORDER BY created_at ASC, rowid ASC"
    ),
  ]);

  const jobsByEvent = new Map<string, JobRow[]>();
  for (const row of jobResult.results as JobRow[]) {
    const existing = jobsByEvent.get(row.event_id) ?? [];
    existing.push(row);
    jobsByEvent.set(row.event_id, existing);
  }

  return (eventResult.results as EventRow[]).map((event) => ({
    id: event.id,
    name: event.name,
    createdAt: event.created_at,
    jobs: (jobsByEvent.get(event.id) ?? []).map((job) => ({
      id: job.id,
      title: job.title,
      details: job.details,
      done: Boolean(job.done),
      completedBy: job.completed_by,
      completedAt: job.completed_at,
      createdAt: job.created_at,
    })),
  }));
}

function text(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

export async function GET() {
  try {
    return Response.json({ events: await readBoard() });
  } catch (error) {
    console.error("Failed to read board", error);
    return Response.json(
      { error: "We couldn’t load the shift board. Please try again." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    await ensureSchema();
    const db = getD1();
    const payload = (await request.json()) as Record<string, unknown>;
    const action = text(payload.action, 32);

    if (action === "createEvent") {
      const name = text(payload.name, 80);
      if (!name) {
        return Response.json({ error: "Give the event a name." }, { status: 400 });
      }
      const id = crypto.randomUUID();
      await db.prepare("INSERT INTO events (id, name) VALUES (?, ?)").bind(id, name).run();
      return Response.json({ events: await readBoard(), selectedEventId: id }, { status: 201 });
    }

    if (action === "createJob") {
      const eventId = text(payload.eventId, 64);
      const title = text(payload.title, 140);
      const details = text(payload.details, 1200);
      if (!eventId || !title) {
        return Response.json({ error: "Add a short job title." }, { status: 400 });
      }
      const event = await db.prepare("SELECT id FROM events WHERE id = ?").bind(eventId).first();
      if (!event) {
        return Response.json({ error: "That event is no longer available." }, { status: 404 });
      }
      await db
        .prepare("INSERT INTO jobs (id, event_id, title, details) VALUES (?, ?, ?, ?)")
        .bind(crypto.randomUUID(), eventId, title, details)
        .run();
      return Response.json({ events: await readBoard() }, { status: 201 });
    }

    if (action === "completeJob") {
      const jobId = text(payload.jobId, 64);
      const initials = text(payload.initials, 4).toUpperCase();
      if (!jobId || !/^[A-Z0-9]{1,4}$/.test(initials)) {
        return Response.json(
          { error: "Add 1–4 letters or numbers for your initials." },
          { status: 400 }
        );
      }
      await db
        .prepare(
          "UPDATE jobs SET done = 1, completed_by = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ?"
        )
        .bind(initials, jobId)
        .run();
      return Response.json({ events: await readBoard() });
    }

    if (action === "reopenJob") {
      const jobId = text(payload.jobId, 64);
      if (!jobId) {
        return Response.json({ error: "Choose a job to reopen." }, { status: 400 });
      }
      await db
        .prepare(
          "UPDATE jobs SET done = 0, completed_by = NULL, completed_at = NULL WHERE id = ?"
        )
        .bind(jobId)
        .run();
      return Response.json({ events: await readBoard() });
    }

    return Response.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    console.error("Failed to update board", error);
    return Response.json(
      { error: "That update didn’t stick. Please try again." },
      { status: 500 }
    );
  }
}
