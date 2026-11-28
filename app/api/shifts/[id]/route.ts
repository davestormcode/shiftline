import { changeLiveShift, liveHeaders, liveShiftFailure, readLiveShift } from "@/lib/live-shift";
import { hasPmSession } from "@/lib/pm-auth";

type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  try {
    return Response.json(await readLiveShift((await params).id), { headers: liveHeaders });
  } catch (error) { return liveShiftFailure(error); }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const body = await request.json().catch(() => null);
    if (!body?.action || typeof body.action !== "object") {
      return Response.json({ error: "Choose a valid action." }, { status: 400, headers: liveHeaders });
    }
    if (body.action.type !== "complete" && !await hasPmSession()) {
      return Response.json({ error: "Sign in to the PM area to change the plan." }, { status: 401, headers: liveHeaders });
    }
    return Response.json(await changeLiveShift((await params).id, body.action, body.revision), { headers: liveHeaders });
  } catch (error) { return liveShiftFailure(error); }
}
