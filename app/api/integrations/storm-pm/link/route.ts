import { hasPmSession } from "@/lib/pm-auth";
import { isStormPmMutationOrigin } from "@/lib/storm-pm-auth";
import { getStormPmConfig } from "@/lib/storm-pm-contract";
import { linkExistingStormPmEvent, readStormPmLinks, StormPmStoreError } from "@/lib/storm-pm-store";

export const preferredRegion = "lhr1";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" };
const fail = (message: string, status: number) => Response.json({ error: message }, { status, headers });

async function requireStandalonePm() {
  if (!getStormPmConfig()) return fail("The STORM PM connection is unavailable.", 404);
  if (!await hasPmSession()) return fail("Sign in to GIFF PM control to manage this link.", 401);
  return null;
}

function failure(error: unknown) {
  return error instanceof StormPmStoreError ? fail(error.message, error.status) : fail("GIFF could not check the job link. Please try again.", 503);
}

export async function GET(request: Request) {
  try {
    const denied = await requireStandalonePm();
    if (denied) return denied;
    const eventId = new URL(request.url).searchParams.get("eventId") || "";
    return Response.json(await readStormPmLinks(eventId), { headers });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    const denied = await requireStandalonePm();
    if (denied) return denied;
    if (!isStormPmMutationOrigin(request)) return fail("Open this event from GIFF PM control.", 403);
    if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return fail("Send a JSON job link.", 415);
    const form = await request.json().catch(() => null);
    if (!form || typeof form.eventId !== "string" || typeof form.jobKey !== "string") return fail("Choose a GIFF and enter the full job key.", 400);
    return Response.json(await linkExistingStormPmEvent(form.eventId, form.jobKey.trim()), { headers });
  } catch (error) { return failure(error); }
}
