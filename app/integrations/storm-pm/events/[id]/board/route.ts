import { changeLiveShift, liveShiftFailure, readLiveShift } from "@/lib/live-shift";
import { getStormPmSession, isStormPmMutationOrigin } from "@/lib/storm-pm-auth";
import { getStormPmConfig, stormPmHeaders } from "@/lib/storm-pm-contract";

type Context = { params: Promise<{ id: string }> };
export const preferredRegion = "lhr1";
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: stormPmHeaders(getStormPmConfig()) });
const expired = () => reply({ error: "Reconnect this event in STORM PM to continue planning." }, 401);

export async function GET(_request: Request, { params }: Context) {
  try {
    const { id } = await params;
    if (!await getStormPmSession(id)) return expired();
    return reply(await readLiveShift(id));
  } catch (error) { return liveShiftFailure(error); }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    if (!isStormPmMutationOrigin(request)) return reply({ error: "Open this planner from STORM PM." }, 403);
    const { id } = await params;
    const session = await getStormPmSession(id);
    if (!session) return expired();
    const body = await request.json().catch(() => null);
    // Crew completion has its own event link. A planning grant covers only this event's PM controls.
    if (!["add", "edit", "remove", "reorder", "moveToNextShift", "reopen", "addDay", "renameDay", "activate", "setReadyBy"].includes(body?.action?.type)) {
      return reply({ error: "Choose an available planning action." }, 400);
    }
    return reply(await changeLiveShift(id, body.action, body.revision, session.actor));
  } catch (error) { return liveShiftFailure(error); }
}
