import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { getSql } from "@/db";
import { exampleBoard } from "@/app/trial/example";
import { applyAction, TaskChangedError, TrialInputError, type TrialAction, type TrialBoard } from "@/app/trial/model";
import { ANYONE, departmentKey, departmentOptions } from "@/lib/departments";

type RecordRow = { board: TrialBoard; revision: number; pm_hash: string };
type Snapshot = Pick<RecordRow, "board" | "revision">;
const snapshot = ({ board, revision }: RecordRow): Snapshot => ({ board, revision });
const hash = (key: string) => createHash("sha256").update(key).digest("hex");
export const trialEnabled = () => !process.env.VERCEL_ENV || process.env.VERCEL_ENV === "development" || process.env.VERCEL_ENV === "preview";

export class TrialHttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

const ddl = "CREATE TABLE IF NOT EXISTS giff_shift_trials_v1 (id TEXT PRIMARY KEY, pm_hash TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0, board TEXT NOT NULL)";
const departmentDdl = "CREATE TABLE IF NOT EXISTS giff_trial_departments_v1 (key TEXT PRIMARY KEY, name TEXT NOT NULL)";
let local: import("node:sqlite").DatabaseSync | undefined;
let remoteReady: Promise<unknown> | undefined;

async function store() {
  if (!trialEnabled()) throw new TrialHttpError(404, "Trial unavailable.");
  if (process.env.VERCEL_ENV === "preview") {
    if (process.env.STORM_GIFF_DB_SCHEMA !== "storm_giff_preview") throw new TrialHttpError(503, "Trial storage is not configured.");
    const sql = getSql();
    remoteReady ??= sql.transaction([sql.query(ddl), sql.query(departmentDdl)]).catch(error => { remoteReady = undefined; throw error; });
    await remoteReady;
    return {
      insert: (id: string, pm: string, board: string) => sql`INSERT INTO giff_shift_trials_v1 (id,pm_hash,board) VALUES (${id},${pm},${board})`,
      read: async (id: string) => (await sql`SELECT board,revision,pm_hash FROM giff_shift_trials_v1 WHERE id = ${id}`)[0],
      departments: async () => (await sql`SELECT name FROM giff_trial_departments_v1 ORDER BY key`).map(row => String(row.name)),
      update: async (id: string, rev: number, board: string, departments: string[]) => (await sql`
        WITH writing AS (UPDATE giff_shift_trials_v1 SET board = ${board}, revision = revision + 1 WHERE id = ${id} AND revision = ${rev} RETURNING revision),
        saved AS (INSERT INTO giff_trial_departments_v1 (key, name)
          SELECT item->>'key', item->>'name' FROM writing CROSS JOIN jsonb_array_elements(${JSON.stringify(departments.map(name => ({ key: departmentKey(name), name })))}::jsonb) AS item
          ON CONFLICT (key) DO NOTHING)
        SELECT revision FROM writing`).length > 0,
    };
  }
  if (!local) {
    const { DatabaseSync } = await import("node:sqlite");
    local = new DatabaseSync(path.join(tmpdir(), "storm-giff-shift-trials-v1.sqlite"));
    local.exec(ddl);
    local.exec(departmentDdl);
  }
  const db = local;
  return {
    insert: (id: string, pm: string, board: string) => db.prepare("INSERT INTO giff_shift_trials_v1 (id,pm_hash,board) VALUES (?,?,?)").run(id,pm,board),
    read: (id: string) => db.prepare("SELECT board,revision,pm_hash FROM giff_shift_trials_v1 WHERE id = ?").get(id),
    departments: () => db.prepare("SELECT name FROM giff_trial_departments_v1 ORDER BY key").all().map(row => String(row.name)),
    update: (id: string, rev: number, board: string, departments: string[]) => {
      db.exec("BEGIN IMMEDIATE");
      try {
        const changed = db.prepare("UPDATE giff_shift_trials_v1 SET board = ?, revision = revision + 1 WHERE id = ? AND revision = ?").run(board,id,rev).changes === 1;
        if (changed) for (const name of departments) db.prepare("INSERT INTO giff_trial_departments_v1 (key, name) VALUES (?, ?) ON CONFLICT (key) DO NOTHING").run(departmentKey(name), name);
        db.exec("COMMIT");
        return changed;
      } catch (error) { db.exec("ROLLBACK"); throw error; }
    },
  };
}

export async function createTrial(size: 10 | 30 | 60) {
  const id = randomUUID();
  const pmToken = randomBytes(24).toString("base64url");
  const db = await store();
  await db.insert(id, hash(pmToken), JSON.stringify(exampleBoard(size)));
  return { id, pmToken };
}

async function readRow(id: string): Promise<RecordRow> {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new TrialHttpError(404, "Trial board not found.");
  const db = await store();
  const row = await db.read(id);
  if (!row) throw new TrialHttpError(404, "Trial board not found.");
  const board: TrialBoard = JSON.parse(String(row.board));
  board.departments = departmentOptions([...await db.departments(), ...(board.departments ?? []), ...board.tasks.map(task => task.department)]);
  board.tasks = board.tasks.map(task => ({ ...task, department: board.departments!.find(name => departmentKey(name) === departmentKey(task.department ?? ANYONE)) ?? ANYONE }));
  return { board, revision: Number(row.revision), pm_hash: String(row.pm_hash) };
}
export async function readTrial(id: string) { return snapshot(await readRow(id)); }

export async function changeTrial(id: string, action: TrialAction, revision: number, token: string) {
  if (!action || typeof action !== "object" || !Number.isSafeInteger(revision) || revision < 0) throw new TrialInputError("Refresh the board and try again.");
  const db = await store();
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await readRow(id);
    if (action.type !== "complete") {
      if (!token || !timingSafeEqual(Buffer.from(hash(token)), Buffer.from(row.pm_hash))) throw new TrialHttpError(403, "Open the private PM link to change the plan.");
      if (revision !== row.revision) break;
    }
    const board = applyAction(row.board, action);
    if (board === row.board) return snapshot(row);
    if (action.type === "complete" && action.taskVersion === undefined && revision !== row.revision) throw new TaskChangedError();
    if (await db.update(id, row.revision, JSON.stringify(board), board.departments ?? [])) return readTrial(id);
  }
  throw new TrialHttpError(409, "Someone updated this board. Check the latest list and try again.");
}

export function trialFailure(error: unknown) {
  if (error instanceof TaskChangedError) return Response.json({ error: error.message }, { status: 409, headers: { "Cache-Control": "no-store" } });
  const status = error instanceof TrialHttpError ? error.status : error instanceof TrialInputError || error instanceof SyntaxError ? 400 : 503;
  const message = error instanceof TrialHttpError || error instanceof TrialInputError ? error.message : status === 400 ? "Check the request and try again." : "The trial board is temporarily unavailable. Please try again.";
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}
