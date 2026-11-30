import "server-only";
import { ensureSchema, getSql } from "../db";
import { applyAction, TaskChangedError, TrialInputError, type TrialAction, type TrialBoard } from "../app/trial/model";
import { ANYONE, departmentKey } from "./departments";

export type LiveShiftSnapshot = {
  board: TrialBoard;
  revision: number;
  pmName: string;
  departureAt: string | null;
  archived: boolean;
};

export class LiveShiftError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const missing = "That GIFF link isn’t available. Ask the project manager to share it again.";
const stale = "Someone updated this board. Check the latest list and try again.";

export async function readLiveShift(eventId: string): Promise<LiveShiftSnapshot> {
  if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(eventId)) throw new LiveShiftError(404, missing);
  await ensureSchema();
  const sql = getSql();
  // One SQL statement keeps revision, day selection and the task list in the same snapshot.
  const [event] = await sql`
    SELECT e.name, e.pm_name, e.departure_at, e.archived_at, e.shift_days, e.active_shift, e.shift_revision,
      (SELECT jsonb_agg(name ORDER BY key <> 'anyone', name) FROM departments) AS departments,
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', j.id, 'day', j.shift_day, 'title', j.title, 'location', j.location,
          'hours', j.hours, 'people', j.people, 'waiting', j.status = 'blocked',
          'done', j.done OR j.status = 'done', 'completedBy', COALESCE(j.completed_by, ''), 'completedAt', j.completed_at, 'version', j.updated_at::text,
          'details', j.details, 'department', COALESCE(d.name, 'Anyone'), 'priority', j.priority, 'assignee', j.assignee, 'blockedReason', j.blocked_reason
        ) ORDER BY j.sort_order, j.created_at, j.id)
        FROM jobs j LEFT JOIN departments d ON d.key = j.department_key WHERE j.event_id = e.id AND j.archived_at IS NULL
      ), '[]'::jsonb) AS tasks
    FROM events e WHERE e.id = ${eventId}
  `;
  if (!event) throw new LiveShiftError(404, missing);
  const departureAt: string | null = event.departure_at?.toISOString() ?? null;
  return {
    board: { name: event.name, activeDay: event.active_shift, days: event.shift_days, tasks: event.tasks, departments: event.departments, readyBy: departureAt },
    revision: event.shift_revision,
    pmName: event.pm_name,
    departureAt,
    archived: Boolean(event.archived_at),
  };
}

// Each job operation reads the event ID from the revision-guarded write below.
// A competing event edit therefore saves neither a partial job change nor an activity entry.
function jobChange(action: TrialAction, before: TrialBoard, after: TrialBoard) {
  const sql = getSql();
  if (action.type === "setReadyBy") {
    return {
      query: sql`SELECT id FROM writing`, kind: "ready_by_updated",
      description: after.readyBy ? `Set ready-by time to ${action.readyBy} (Europe/London)` : "Cleared the ready-by time",
    };
  }
  if (action.type === "renameDay") {
    const previous = before.days.find(d => d.id === action.day)!;
    const renamed = after.days.find(d => d.id === action.day)!;
    return {
      query: sql`SELECT id FROM writing`,
      kind: "shift_renamed", description: `Renamed shift from ${previous.label} to ${renamed.label}`,
    };
  }
  if (action.type === "addDay" || action.type === "activate") {
    const day = action.type === "addDay" ? after.days.at(-1) : after.days.find(d => d.id === action.day);
    return {
      query: sql`SELECT id FROM writing`,
      kind: action.type === "addDay" ? "shift_created" : "shift_activated",
      description: action.type === "addDay" ? `Added shift ${day?.label}` : `Set ${day?.label} live`,
    };
  }
  if (action.type === "add") {
    const added = after.tasks.slice(before.tasks.length);
    return {
      query: sql`INSERT INTO jobs (id, event_id, title, details, department_key, shift_day, location, people, hours, sort_order)
        SELECT (item->>'id')::uuid, writing.id, item->>'title', item->>'details', ${departmentKey(added[0].department ?? ANYONE)}, item->>'day', item->>'location',
          (item->>'people')::integer, (item->>'hours')::double precision,
          (COALESCE((SELECT MAX(sort_order) FROM jobs WHERE event_id = writing.id), -1) + ordinality)::integer
        FROM writing CROSS JOIN jsonb_array_elements(${JSON.stringify(added)}::jsonb) WITH ORDINALITY AS rows(item, ordinality)
        RETURNING id`,
      kind: "task_created", description: added.length === 1 ? `Added ${added[0].title}` : `Added ${added.length} jobs`,
    };
  }
  if (action.type === "reorder") return {
    query: sql`UPDATE jobs j SET sort_order = order_list.ordinality - 1, updated_at = CURRENT_TIMESTAMP
      FROM writing CROSS JOIN jsonb_array_elements_text(${JSON.stringify(action.ids)}::jsonb) WITH ORDINALITY AS order_list(id, ordinality)
      WHERE j.event_id = writing.id AND j.shift_day = ${action.day} AND j.id = order_list.id::uuid AND j.archived_at IS NULL
      RETURNING j.id`,
    kind: "tasks_reordered", description: "Updated the running order",
  };
  const target = sql`FROM writing WHERE jobs.event_id = writing.id AND jobs.id = ${action.id} AND jobs.archived_at IS NULL RETURNING jobs.id`;
  const task = before.tasks.find(t => t.id === action.id)!;
  if (action.type === "remove") return {
    query: sql`UPDATE jobs SET archived_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP ${target}`,
    kind: "task_archived", description: `Archived ${task.title}`,
  };
  if (action.type === "moveToNextShift") {
    const moved = after.tasks.find(item => item.id === task.id)!;
    const previousDay = before.days.find(day => day.id === task.day)!;
    const nextDay = after.days.find(day => day.id === moved.day)!;
    return {
      query: sql`UPDATE jobs SET shift_day = ${moved.day},
        sort_order = (SELECT COALESCE(MAX(j.sort_order), -1) + 1 FROM jobs j WHERE j.event_id = jobs.event_id),
        updated_at = CURRENT_TIMESTAMP ${target}`,
      kind: "task_moved", description: `Moved ${task.title} from ${previousDay.label} to ${nextDay.label}`,
    };
  }
  if (action.type === "edit") {
    const updated = after.tasks.find(t => t.id === action.id)!;
    return {
      query: sql`UPDATE jobs SET title = ${updated.title}, details = ${updated.details ?? ""}, department_key = ${departmentKey(updated.department ?? ANYONE)}, location = ${updated.location}, people = ${updated.people},
        hours = ${updated.hours}, shift_day = ${updated.day}, status = CASE WHEN done OR status = 'done' THEN 'done'
          WHEN ${updated.waiting} THEN 'blocked' ELSE 'needs_doing' END,
        blocked_reason = CASE WHEN ${updated.waiting} THEN blocked_reason ELSE '' END, updated_at = CURRENT_TIMESTAMP ${target}`,
      kind: "task_edited", description: `Updated ${updated.title}`,
    };
  }
  if (action.type === "complete") {
    const completed = after.tasks.find(t => t.id === action.id)!;
    return {
      query: sql`UPDATE jobs SET done = TRUE, status = 'done', blocked_reason = '', completed_by = ${completed.completedBy},
        completed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP ${target}`,
      kind: "task_completed", description: `Completed ${task.title}`, actor: completed.completedBy,
    };
  }
  return {
    query: sql`UPDATE jobs SET done = FALSE, status = 'needs_doing', blocked_reason = '', completed_by = NULL,
      completed_at = NULL, updated_at = CURRENT_TIMESTAMP ${target}`,
    kind: "completion_undone", description: `Reopened ${task.title}`,
  };
}

export async function changeLiveShift(eventId: string, action: TrialAction, revision: number, plannerActor = "PM") {
  if (!action || typeof action !== "object" || !Number.isSafeInteger(revision) || revision < 0) {
    throw new TrialInputError("Refresh the board and try again.");
  }
  const sql = getSql();
  for (let attempt = 0; attempt < 8; attempt++) {
    const state = await readLiveShift(eventId);
    if (state.archived) throw new LiveShiftError(409, "This GIFF is archived and read-only.");
    if (action.type !== "complete" && revision !== state.revision) throw new LiveShiftError(409, stale);
    const next = applyAction(state.board, action);
    if (next === state.board) return state;
    if (action.type === "complete" && action.taskVersion === undefined && revision !== state.revision) throw new TaskChangedError();
    const change = jobChange(action, state.board, next);
    const department = action.type === "add" ? next.tasks.at(-1)?.department : action.type === "edit" ? next.tasks.find(task => task.id === action.id)?.department : undefined;
    const rows = await sql`
      WITH writing AS (
        UPDATE events SET shift_revision = shift_revision + 1, active_shift = ${next.activeDay},
          departure_at = ${action.type === "setReadyBy" ? sql`${next.readyBy ?? null}` : sql`departure_at`},
          shift_days = ${JSON.stringify(next.days)}::jsonb, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${eventId} AND archived_at IS NULL AND shift_revision = ${state.revision} RETURNING id
      ), saved_department AS (
        INSERT INTO departments (key, name)
        SELECT ${departmentKey(department ?? ANYONE)}, ${department ?? ANYONE} FROM writing WHERE ${department !== undefined}
        ON CONFLICT (key) DO NOTHING RETURNING key
      ), changed_jobs AS (${change.query})
      INSERT INTO activity (id, event_id, job_id, action, actor, description)
        SELECT ${crypto.randomUUID()}, writing.id, ${"id" in action ? action.id : null}::uuid, ${change.kind},
          ${change.actor ?? plannerActor}, ${change.description}
        FROM writing RETURNING id
    `;
    if (rows.length) return readLiveShift(eventId);
    if (action.type !== "complete") throw new LiveShiftError(409, stale);
  }
  throw new LiveShiftError(409, stale);
}

export const liveHeaders = { "Cache-Control": "private, no-store, max-age=0" };
export function liveShiftFailure(error: unknown) {
  if (error instanceof TaskChangedError) return Response.json({ error: error.message }, { status: 409, headers: liveHeaders });
  if (error instanceof LiveShiftError || error instanceof TrialInputError) {
    return Response.json({ error: error.message }, { status: error instanceof LiveShiftError ? error.status : 400, headers: liveHeaders });
  }
  console.error("GIFF shift operation failed", error instanceof Error ? error.name : "unknown error");
  return Response.json({ error: "We couldn’t reach this GIFF. Please try again." }, { status: 503, headers: liveHeaders });
}
