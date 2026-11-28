import { createHmac, timingSafeEqual } from "node:crypto";

type Environment = Readonly<Record<string, string | undefined>>;
export type StormPmConfig = { secret: string; pmOrigin: string; giffOrigin: string; secure: boolean };
export function stormPmHeaders(config: StormPmConfig | null) {
  return {
    "Cache-Control": "private, no-store, max-age=0",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "frame-ancestors " + (config ? `'self' ${config.pmOrigin}` : "'none'"),
  };
}
export type StormPmClaims = {
  v: 1; iss: "storm-pm"; aud: "storm-giff:launch"; sub: string;
  iat: number; exp: number; jti: string; intent: "open" | "renew"; jobKey: string; jobKeys: string[];
  actor: { name: string; email: string };
  job: { reference: string; name: string; pmName: string; location: string; startsAt: string | null; endsAt: string | null; syncedAt: string | null };
};

export const stormPmTokenLimit = 16_384;
const skewSeconds = 10;
const pmProduction = "https://pm.storm-tools.com";
const giffProduction = "https://giff.storm-tools.com";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const isStormPmJobKey = (value: unknown): value is string => typeof value === "string" &&
  (/^onrent:[1-9][0-9]{0,18}$/.test(value) || (value.startsWith("pm:") && uuid.test(value.slice(3))));

function exactOrigin(raw: string | undefined, local: boolean): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.origin !== raw || url.username || url.password) return null;
    return local ? url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname) ? raw : null
      : url.protocol === "https:" ? raw : null;
  } catch { return null; }
}

/** Preview secrets and origins are deployment-scoped. The fixture only accepts this exact protected deployment. */
export function getStormPmConfig(env: Environment = process.env): StormPmConfig | null {
  const secret = env.STORM_PM_GIFF_SECRET;
  if (env.STORM_GIFF_PM_ENABLED !== "true" || !secret || !/^[a-f\d]{64}$/i.test(secret) || secret === env.PM_ACCESS_CODE) return null;
  if (env.VERCEL_ENV === "production") {
    if (env.STORM_GIFF_DB_SCHEMA === "storm_giff_preview") return null;
    return { secret, pmOrigin: pmProduction, giffOrigin: giffProduction, secure: true };
  }
  if (env.VERCEL_ENV === "preview" && env.STORM_GIFF_DB_SCHEMA === "storm_giff_preview") {
    if (!env.VERCEL_URL || !/^[a-z0-9-]+\.vercel\.app$/.test(env.VERCEL_URL)) return null;
    const giffOrigin = `https://${env.VERCEL_URL}`;
    const fixture = env.STORM_GIFF_PM_PREVIEW_FIXTURE === "true" && env.STORM_GIFF_PM_PREVIEW_ORIGIN === "self";
    const pmOrigin = fixture ? giffOrigin : exactOrigin(env.STORM_GIFF_PM_PREVIEW_ORIGIN, false);
    if (!pmOrigin || pmOrigin === pmProduction || pmOrigin === giffProduction || (!fixture && pmOrigin === giffOrigin)) return null;
    return { secret, pmOrigin, giffOrigin, secure: true };
  }
  if (env.VERCEL || env.VERCEL_ENV || env.NODE_ENV !== "development") return null;
  const pmOrigin = exactOrigin(env.STORM_GIFF_PM_DEV_ORIGIN, true);
  const giffOrigin = exactOrigin(env.STORM_GIFF_DEV_ORIGIN, true);
  return pmOrigin && giffOrigin && pmOrigin !== giffOrigin ? { secret, pmOrigin, giffOrigin, secure: false } : null;
}

function fields(value: unknown, keys: string): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const required = keys.split(" ");
  return Object.keys(value).length === required.length && required.every(key => Object.hasOwn(value, key));
}
function bounded(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max && value === value.trim() && !value.includes("\0");
}
const date = (value: unknown) => value === null || (typeof value === "string" && value.length <= 40 &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value);

/** Verify the encoded header and payload as signed, before interpreting either JSON object. */
export function verifyStormPmToken(token: unknown, secret: string, now = Math.floor(Date.now() / 1000)): StormPmClaims | null {
  if (typeof token !== "string" || token.length > stormPmTokenLimit || !/^[a-f\d]{64}$/i.test(secret)) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || !parts.every(p => /^[A-Za-z0-9_-]+$/.test(p))) return null;
  const [header, body, signature] = parts;
  const expected = createHmac("sha256", Buffer.from(secret,"hex")).update(`${header}.${body}`).digest("base64url");
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null;
  try {
    const h = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
    const c = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!fields(h, "alg typ") || h.alg !== "HS256" || h.typ !== "JWT" ||
        !fields(c, "v iss aud sub iat exp jti intent jobKey jobKeys actor job") ||
        c.v !== 1 || c.iss !== "storm-pm" || c.aud !== "storm-giff:launch" ||
        (c.intent !== "open" && c.intent !== "renew") || typeof c.jti !== "string" || !uuid.test(c.jti)) return null;
    if (typeof c.iat !== "number" || !Number.isSafeInteger(c.iat) || typeof c.exp !== "number" || !Number.isSafeInteger(c.exp) ||
        c.iat > now + skewSeconds || c.exp <= now - skewSeconds || c.exp <= c.iat || c.exp - c.iat > 180) return null;
    if (!isStormPmJobKey(c.jobKey) || !Array.isArray(c.jobKeys) || c.jobKeys.length < 1 || c.jobKeys.length > 2 ||
        !c.jobKeys.every(isStormPmJobKey) || !c.jobKeys.includes(c.jobKey) ||
        new Set(c.jobKeys.map(key => key.split(":")[0])).size !== c.jobKeys.length) return null;
    if (!bounded(c.sub,320) || c.sub !== c.sub.toLowerCase() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.sub) ||
        !fields(c.actor, "name email") || c.actor.email !== c.sub || !bounded(c.actor.name,200) ||
        !fields(c.job, "reference name pmName location startsAt endsAt syncedAt") ||
        !bounded(c.job.name,500) || !c.job.name || !bounded(c.job.pmName,200) || !bounded(c.job.location,1000) ||
        !bounded(c.job.reference,128) || !date(c.job.startsAt) || !date(c.job.endsAt) || !date(c.job.syncedAt)) return null;
    return c as StormPmClaims;
  } catch { return null; }
}

type Grant = { eventId: string; jobKey: string; actor: string; expiresAt: number; startedAt: number };
const sessionLifetime = 30 * 60;
const absoluteLifetime = 8 * 60 * 60;
export function issueStormPmGrant(config: StormPmConfig, eventId: string, claims: StormPmClaims, now: number, startedAt = now) {
  const expiresAt = Math.min(now + sessionLifetime, startedAt + absoluteLifetime);
  if (expiresAt <= now) throw new Error("Open the job again in STORM PM.");
  const grant: Grant = { eventId, jobKey: claims.jobKey, actor: claims.sub, startedAt, expiresAt };
  const body = Buffer.from(JSON.stringify(grant)).toString("base64url");
  // A suspended browser can still present its receipt with a fresh signed
  // assertion after its planning authority expires. Renewal never extends this deadline.
  return { token: `${body}.${grantMac(config,body)}`, expiresAt, maxAge: startedAt + absoluteLifetime - now };
}
function grantMac(config: StormPmConfig, body: string) {
  return createHmac("sha256", Buffer.from(config.secret, "hex"))
    .update(`storm-giff:planning:v1\n${config.pmOrigin}\n${config.giffOrigin}\n${body}`).digest("base64url");
}
export function readStormPmGrant(config: StormPmConfig, eventId: string, raw: string | undefined, now: number, forRenewal = false): Grant | null {
  if (!raw || raw.length > 4096) return null;
  const split = raw.split(".");
  if (split.length !== 2 || !split.every(p => /^[A-Za-z0-9_-]+$/.test(p))) return null;
  const [body, signature] = split;
  const expected = grantMac(config, body);
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature),Buffer.from(expected))) return null;
  try {
    const g: Grant = JSON.parse(Buffer.from(body,"base64url").toString("utf8"));
    if (g.eventId !== eventId || !isStormPmJobKey(g.jobKey) || typeof g.actor !== "string" ||
        !Number.isSafeInteger(g.startedAt) || !Number.isSafeInteger(g.expiresAt) || g.startedAt > now ||
        g.expiresAt > g.startedAt + absoluteLifetime || now >= g.startedAt + absoluteLifetime ||
        (!forRenewal && now >= g.expiresAt)) return null;
    return g;
  } catch { return null; }
}
