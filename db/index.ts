import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

let schemaReady: Promise<void> | undefined;

export function getD1() {
  if (!env.DB) {
    throw new Error("The shared Shiftline database is unavailable.");
  }

  return env.DB;
}

export async function ensureSchema() {
  const d1 = getD1();

  schemaReady ??= d1
    .batch([
      d1.prepare(`CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
      )`),
      d1.prepare(`CREATE TABLE IF NOT EXISTS jobs (
        id TEXT PRIMARY KEY NOT NULL,
        event_id TEXT NOT NULL,
        title TEXT NOT NULL,
        details TEXT DEFAULT '' NOT NULL,
        done INTEGER DEFAULT 0 NOT NULL,
        completed_by TEXT,
        completed_at TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
        FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
      )`),
      d1.prepare(
        "CREATE INDEX IF NOT EXISTS jobs_event_id_idx ON jobs (event_id)"
      ),
    ])
    .then(() => undefined)
    .catch((error) => {
      schemaReady = undefined;
      throw error;
    });

  return schemaReady;
}

export function getDb() {
  return drizzle(getD1(), { schema });
}
