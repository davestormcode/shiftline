import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let schemaReady: Promise<void> | undefined;
const globalForDatabase = globalThis as unknown as {
  shiftlineSql?: NeonQueryFunction<false, false>;
};

export function getSql() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured for STORM GIFF.");
  }

  globalForDatabase.shiftlineSql ??= neon(databaseUrl);

  return globalForDatabase.shiftlineSql;
}

export async function ensureSchema() {
  const sql = getSql();

  schemaReady ??= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS events (
      id UUID PRIMARY KEY,
      name TEXT NOT NULL,
      pm_name TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`;
    await sql`CREATE TABLE IF NOT EXISTS jobs (
      id UUID PRIMARY KEY,
      event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      priority TEXT NOT NULL DEFAULT 'normal',
      sort_order INTEGER NOT NULL DEFAULT 0,
      assignee TEXT,
      done BOOLEAN NOT NULL DEFAULT FALSE,
      completed_by TEXT,
      completed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`;
    await sql`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal'`;
    await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS pm_name TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS assignee TEXT`;
    await sql`CREATE INDEX IF NOT EXISTS jobs_event_id_idx ON jobs (event_id)`;
    await sql`CREATE INDEX IF NOT EXISTS jobs_event_sort_order_idx ON jobs (event_id, sort_order)`;
    await sql`CREATE INDEX IF NOT EXISTS jobs_event_priority_idx ON jobs (event_id, priority)`;
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });

  return schemaReady;
}
