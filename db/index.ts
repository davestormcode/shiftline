import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let schemaReady: Promise<void> | undefined;
const globalForDatabase = globalThis as unknown as {
  shiftlineSql?: NeonQueryFunction<false, false>;
  shiftlineAdminSql?: NeonQueryFunction<false, false>;
};

const previewSchema = "storm_giff_preview";
const previewDatabase = "shiftline_preview";

function configuredSchema() {
  return process.env.STORM_GIFF_DB_SCHEMA === previewSchema ? previewSchema : null;
}

function databaseUrl() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL is not configured for STORM GIFF.");
  return value;
}

export function scopedDatabaseUrl() {
  const value = databaseUrl();
  if (!configuredSchema()) return value;
  const url = new URL(value);
  url.pathname = `/${previewDatabase}`;
  return url.toString();
}

export function getSql() {
  globalForDatabase.shiftlineSql ??= neon(scopedDatabaseUrl());

  return globalForDatabase.shiftlineSql;
}

export async function ensureSchema() {
  schemaReady ??= (async () => {
    if (configuredSchema()) {
      globalForDatabase.shiftlineAdminSql ??= neon(databaseUrl());
      const existing = await globalForDatabase.shiftlineAdminSql`
        SELECT 1 FROM pg_database WHERE datname = 'shiftline_preview'
      `;
      if (existing.length === 0) {
        await globalForDatabase.shiftlineAdminSql.query("CREATE DATABASE shiftline_preview");
      }
    }
    const sql = getSql();
    await sql`CREATE TABLE IF NOT EXISTS departments (key TEXT PRIMARY KEY, name TEXT NOT NULL)`;
    await sql`INSERT INTO departments (key, name) VALUES ('anyone', 'Anyone') ON CONFLICT (key) DO NOTHING`;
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
    await sql`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS department_key TEXT NOT NULL DEFAULT 'anyone'`;
    await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS pm_name TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS assignee TEXT`;
    await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS departure_at TIMESTAMPTZ`;
    await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ`;
    await sql`ALTER TABLE events ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`;
    await sql`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'needs_doing'`;
    await sql`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS blocked_reason TEXT NOT NULL DEFAULT ''`;
    await sql`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ`;
    await sql`ALTER TABLE jobs ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`;
    await sql`ALTER TABLE events
      ADD COLUMN IF NOT EXISTS shift_days JSONB NOT NULL DEFAULT '[{"id":"day-1","label":"Day 1"}]'::jsonb,
      ADD COLUMN IF NOT EXISTS active_shift TEXT NOT NULL DEFAULT 'day-1',
      ADD COLUMN IF NOT EXISTS shift_revision INTEGER NOT NULL DEFAULT 0`;
    await sql`ALTER TABLE jobs
      ADD COLUMN IF NOT EXISTS shift_day TEXT NOT NULL DEFAULT 'day-1',
      ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT '',
      ADD COLUMN IF NOT EXISTS people INTEGER NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS hours DOUBLE PRECISION NOT NULL DEFAULT 1`;
    await sql`UPDATE jobs SET status = 'done' WHERE done = TRUE AND status <> 'done'`;
    await sql`CREATE TABLE IF NOT EXISTS activity (
      id UUID PRIMARY KEY,
      event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      job_id UUID,
      action TEXT NOT NULL,
      actor TEXT NOT NULL,
      description TEXT NOT NULL,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`;
    await sql`CREATE TABLE IF NOT EXISTS pm_login_attempts (
      identifier_hash TEXT PRIMARY KEY,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      window_started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      locked_until TIMESTAMPTZ,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`;
    await sql`CREATE INDEX IF NOT EXISTS jobs_event_id_idx ON jobs (event_id)`;
    await sql`CREATE INDEX IF NOT EXISTS jobs_event_sort_order_idx ON jobs (event_id, sort_order)`;
    await sql`CREATE INDEX IF NOT EXISTS jobs_event_priority_idx ON jobs (event_id, priority)`;
    await sql`CREATE INDEX IF NOT EXISTS jobs_event_status_idx ON jobs (event_id, status, archived_at)`;
    await sql`CREATE INDEX IF NOT EXISTS events_archived_at_idx ON events (archived_at)`;
    await sql`CREATE INDEX IF NOT EXISTS activity_event_created_idx ON activity (event_id, created_at DESC)`;
  })().catch((error) => {
    schemaReady = undefined;
    throw error;
  });

  return schemaReady;
}
