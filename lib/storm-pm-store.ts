import "server-only";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "@neondatabase/serverless";
import { ensureSchema, getSql, scopedDatabaseUrl } from "../db";
import { isStormPmJobKey, type StormPmClaims } from "./storm-pm-contract";

const issuer = "storm-pm";
const conflict = "These job identities already belong to different GIFFs. Ask a PM to review the link.";
let ready: Promise<void> | undefined;

export class StormPmStoreError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

async function ensureConnectionTables() {
  ready ??= (async () => {
    await ensureSchema();
    const sql = getSql();
    const ddl = await readFile(join(process.cwd(), "drizzle/0006_storm_pm_connection.sql"), "utf8");
    await sql.transaction([
      // Concurrent cold starts must not race through the initial CREATE TABLEs.
      sql`SELECT pg_advisory_xact_lock(1701742694, 6)`,
      ...ddl.split("--> statement-breakpoint").map(statement => sql.query(statement.trim())),
    ]);
  })().catch(error => { ready = undefined; throw error; });
  return ready;
}

async function transaction<T>(work: (client: Client) => Promise<T>) {
  await ensureConnectionTables();
  const client = new Client({ connectionString: scopedDatabaseUrl(), connectionTimeoutMillis: 6500 });
  await client.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    await client.query("SET LOCAL lock_timeout = '5s'");
    const value = await work(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

async function lockKeys(client: Client, keys: string[]) {
  // Take locks in one order. The lookup after this sees a previous opener's
  // committed aliases even if that opener was still creating the event on entry.
  for (const key of [...keys].sort()) {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [issuer + "/" + key]);
  }
}

async function attachKeys(client: Client, eventId: string, keys: string[]) {
  const { rows } = await client.query<{ job_key: string }>(
    "INSERT INTO storm_pm_job_links (issuer, job_key, event_id) SELECT $1, key, $2 FROM unnest($3::text[]) AS key ON CONFLICT (issuer, job_key) DO NOTHING RETURNING job_key",
    [issuer, eventId, keys],
  );
  return rows.map(row => row.job_key);
}

async function recordLink(client: Client, eventId: string, actor: string, action: string, description: string, metadata: object) {
  await client.query(
    "INSERT INTO activity (id, event_id, action, actor, description, metadata) VALUES ($1,$2,$3,$4,$5,$6::jsonb)",
    [randomUUID(), eventId, action, actor, description, JSON.stringify(metadata)],
  );
}

export async function redeemStormPmLaunch(claims: StormPmClaims, expectedEventId?: string): Promise<{ eventId: string }> {
  if ((claims.intent === "renew") !== !!expectedEventId) throw new StormPmStoreError(403, "Open this job again from STORM PM.");
  const result = await transaction(async client => {
    await lockKeys(client, claims.jobKeys);
    // Ten seconds of assertion clock skew are accepted by the verifier. Hold
    // receipts for a further minute, and delete expired rows in bounded batches.
    await client.query(`DELETE FROM storm_pm_launch_receipts WHERE (issuer, jti) IN
      (SELECT issuer, jti FROM storm_pm_launch_receipts WHERE expires_at < clock_timestamp()
       ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED)`);
    const receipt = await client.query(`INSERT INTO storm_pm_launch_receipts (issuer, jti, expires_at)
      SELECT $1, $2, to_timestamp($3::double precision + 70)
      WHERE to_timestamp($3::double precision + 10) > clock_timestamp()
      ON CONFLICT (issuer, jti) DO NOTHING RETURNING jti`, [issuer, claims.jti, claims.exp]);
    if (!receipt.rowCount) return new StormPmStoreError(409, "This launch has expired or was already used. Open the job again from STORM PM.");

    const matches = await client.query<{ event_id: string }>(
      "SELECT DISTINCT event_id FROM storm_pm_job_links WHERE issuer = $1 AND job_key = ANY($2::text[])",
      [issuer, claims.jobKeys],
    );
    if (matches.rows.length > 1) return new StormPmStoreError(409, conflict);
    const existing = matches.rows[0]?.event_id;
    if (claims.intent === "renew" && existing !== expectedEventId) {
      return new StormPmStoreError(403, "This job no longer matches the open planner.");
    }
    const eventId = existing ?? randomUUID();
    if (!existing) {
      // Match the standalone editor's 80 UTF-16-unit limit. Preserve the
      // unabridged signed snapshot in the creation activity below.
      const displayName = (value: string) => value.slice(0, 80).replace(/[\uD800-\uDBFF]$/u, "");
      await client.query("INSERT INTO events (id, name, pm_name) VALUES ($1,$2,$3)",
        [eventId, displayName(claims.job.name), displayName(claims.job.pmName)]);
    } else {
      const target = await client.query("SELECT id FROM events WHERE id = $1 FOR UPDATE", [eventId]);
      if (!target.rowCount) return new StormPmStoreError(409, "The linked GIFF is unavailable.");
      const links = await client.query<{job_key:string}>("SELECT job_key FROM storm_pm_job_links WHERE issuer=$1 AND event_id=$2", [issuer,eventId]);
      const sources = new Set(claims.jobKeys.map(key => key.split(":")[0]));
      if (links.rows.some(row => sources.has(row.job_key.split(":")[0]) && !claims.jobKeys.includes(row.job_key))) {
        return new StormPmStoreError(409, conflict);
      }
    }
    const added = await attachKeys(client, eventId, claims.jobKeys);
    if (!existing || added.length) {
      await recordLink(client, eventId, claims.actor.email, existing ? "pm_job_linked" : "pm_event_created",
        existing ? "Linked another STORM PM job identity" : "Created GIFF from STORM PM",
        { actorName: claims.actor.name, jobKey: claims.jobKey, addedKeys: added, job: claims.job });
    }
    const readback = await client.query<{id:string}>(`SELECT e.id FROM events e JOIN storm_pm_job_links l ON l.event_id=e.id
      WHERE e.id=$1 AND l.issuer=$2 AND l.job_key = ANY($3::text[])
      GROUP BY e.id HAVING COUNT(*) = cardinality($3::text[])`, [eventId, issuer, claims.jobKeys]);
    if (!readback.rowCount) throw new Error("STORM PM mapping could not be verified.");
    return { eventId: readback.rows[0].id };
  });
  // Domain denials after receipt consumption must still commit that receipt.
  if (result instanceof StormPmStoreError) throw result;
  return result;
}

function validateEventId(eventId: unknown): asserts eventId is string {
  if (typeof eventId !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(eventId)) {
    throw new StormPmStoreError(400, "Choose an existing GIFF.");
  }
}

export async function readStormPmLinks(eventId: string) {
  validateEventId(eventId);
  await ensureConnectionTables();
  const rows = await getSql()`SELECT e.id, ARRAY(SELECT job_key FROM storm_pm_job_links WHERE issuer=${issuer} AND event_id=e.id ORDER BY job_key) AS keys
    FROM events e WHERE e.id=${eventId}`;
  if (!rows.length) throw new StormPmStoreError(404, "The GIFF could not be found.");
  return { eventId: String(rows[0].id), jobKeys: rows[0].keys as string[] };
}

export async function linkExistingStormPmEvent(eventId: string, jobKey: string) {
  validateEventId(eventId);
  if (!isStormPmJobKey(jobKey)) throw new StormPmStoreError(400, "Enter the full PM or On Rent job key.");
  await transaction(async client => {
    await lockKeys(client, [jobKey]);
    const event = await client.query<{archived_at:Date|null}>("SELECT archived_at FROM events WHERE id=$1 FOR UPDATE", [eventId]);
    if (!event.rowCount) throw new StormPmStoreError(404, "The GIFF could not be found.");
    if (event.rows[0].archived_at) throw new StormPmStoreError(409, "This GIFF is archived and read-only.");
    const links = await client.query<{event_id:string;job_key:string}>(
      "SELECT event_id, job_key FROM storm_pm_job_links WHERE issuer=$1 AND (event_id=$2 OR job_key=$3)",
      [issuer, eventId, jobKey],
    );
    if (links.rows.some(row => row.event_id === eventId && row.job_key === jobKey)) return;
    if (links.rowCount) throw new StormPmStoreError(409, "This job or GIFF already has a different link. Check the existing mapping.");
    await attachKeys(client, eventId, [jobKey]);
    await recordLink(client, eventId, "GIFF PM (access code)", "pm_job_linked", "Linked existing GIFF to STORM PM", { jobKey });
  });
  return readStormPmLinks(eventId);
}
