import "server-only";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getStormPmConfig, issueStormPmGrant, readStormPmGrant, stormPmHeaders, stormPmTokenLimit, verifyStormPmToken, type StormPmConfig } from "./storm-pm-contract";
import { redeemStormPmLaunch, StormPmStoreError } from "./storm-pm-store";
import { readLiveShift } from "./live-shift";

const unixNow = () => Math.floor(Date.now() / 1000);
const eventIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const cookieName = (id: string, config: StormPmConfig) => `${config.secure ? "__Host-" : ""}giff-stormpm-${id}`;

function ownRequest(request: Request, config: StormPmConfig) { return new URL(request.url).origin === config.giffOrigin; }
export function isStormPmMutationOrigin(request: Request) {
  const config = getStormPmConfig();
  return !!config && ownRequest(request,config) && request.headers.get("origin") === config.giffOrigin;
}
export async function getStormPmSession(eventId: string) {
  const config = getStormPmConfig();
  if (!config || !eventIdPattern.test(eventId)) return null;
  const raw = (await cookies()).get(cookieName(eventId,config))?.value;
  const grant = readStormPmGrant(config,eventId,raw,unixNow());
  return grant ? { ...grant, pmOrigin:config.pmOrigin } : null;
}

class RequestError extends Error {
  status: number;
  constructor(status: number) { super("Invalid request."); this.status = status; }
}
async function bodyText(request: Request, type: string) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== type) throw new RequestError(415);
  const limit = stormPmTokenLimit + 2048;
  if (Number(request.headers.get("content-length")) > limit) throw new RequestError(413);
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400);
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) { await reader.cancel(); throw new RequestError(413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  try { return new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)); }
  catch { throw new RequestError(400); }
}

function failureMessage(status: number) {
  if (status === 404) return "This GIFF connection is unavailable.";
  if (status === 409) return "This launch could not be completed. Reopen the job in PM or ask the PM administrator to check its link.";
  if (status === 503) return "GIFF could not load the event. Open the job again in PM.";
  return "Open the job again from STORM PM.";
}
function failure(status: number, config: StormPmConfig | null, renew: boolean, verifiedKey?: string, message = failureMessage(status)) {
  const headers = stormPmHeaders(config);
  if (renew) return NextResponse.json({error:message},{status,headers});
  const nonce = randomBytes(18).toString("base64");
  // The only interpolated values are validated key/origin, a generated nonce and fixed error text.
  const payload = JSON.stringify({type:"storm-giff:ready",jobKey:verifiedKey,available:false,error:message}).replaceAll("<","\\u003c");
  const script = config && verifiedKey ? `<script nonce="${nonce}">if(window.parent!==window)window.parent.postMessage(${payload},${JSON.stringify(config.pmOrigin)});</script>` : "";
  const safeMessage = message.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return new NextResponse(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Open GIFF from PM</title></head><body><p>${safeMessage}</p>${script}</body></html>`, {
    status, headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":`${headers["Content-Security-Policy"]}; default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'`},
  });
}

export async function stormPmExchange(request: Request, renew: boolean) {
  const config = getStormPmConfig();
  if (!config) return failure(404,null,renew);
  const origin = request.headers.get("origin");
  if (!ownRequest(request,config) || origin !== (renew ? config.giffOrigin : config.pmOrigin)) return failure(403,config,renew);
  let verifiedKey: string | undefined;
  try {
    let token: unknown;
    let expectedId: string | undefined;
    if (renew) {
      let data;
      try { data = JSON.parse(await bodyText(request, "application/json")); }
      catch (error) { throw error instanceof RequestError ? error : new RequestError(400); }
      if (!data || typeof data !== "object" || Object.keys(data).length !== 2 ||
          typeof data.eventId !== "string" || !eventIdPattern.test(data.eventId)) throw new RequestError(400);
      token = data.token; expectedId = data.eventId;
    } else {
      const form = new URLSearchParams(await bodyText(request,"application/x-www-form-urlencoded"));
      if (form.size !== 1) throw new RequestError(400);
      token = form.get("token");
    }
    const now = unixNow();
    const claims = verifyStormPmToken(token,config.secret,now);
    if (!claims || claims.intent !== (renew ? "renew" : "open")) return failure(401,config,renew);
    verifiedKey = claims.jobKey;
    let startedAt = now;
    if (expectedId) {
      const raw = (await cookies()).get(cookieName(expectedId,config))?.value;
      const old = readStormPmGrant(config,expectedId,raw,now,true);
      if (!old || old.jobKey !== claims.jobKey || old.actor !== claims.sub) return failure(401,config,true);
      startedAt = old.startedAt;
    }
    const { eventId } = await redeemStormPmLaunch(claims,expectedId);
    // Do not issue a grant on an unverified/create-only receipt.
    await readLiveShift(eventId);
    const grant = issueStormPmGrant(config,eventId,claims,unixNow(),startedAt);
    const headers = stormPmHeaders(config);
    const response = renew ? NextResponse.json({expiresAt:grant.expiresAt},{headers})
      : new NextResponse(null,{status:303,headers:{...headers,Location:`${config.giffOrigin}/integrations/storm-pm/events/${eventId}`}});
    response.cookies.set(cookieName(eventId,config),grant.token,{
      httpOnly:true, secure:config.secure, sameSite:"strict", path:"/", maxAge:grant.maxAge,
    });
    return response;
  } catch (error) {
    const status = error instanceof RequestError || error instanceof StormPmStoreError ? error.status : 503;
    return failure(status,config,renew,verifiedKey,error instanceof StormPmStoreError ? error.message : undefined);
  }
}
