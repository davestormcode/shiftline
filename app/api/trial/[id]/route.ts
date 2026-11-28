import { changeTrial, readTrial, trialFailure } from "@/lib/trial-store";

type Context = { params: Promise<{ id: string }> };
const noStore = { headers: { "Cache-Control": "no-store" } };
export async function GET(_: Request, { params }: Context) {
  try { return Response.json(await readTrial((await params).id), noStore); }
  catch (error) { return trialFailure(error); }
}
export async function PATCH(request: Request, { params }: Context) {
  try {
    const payload = await request.json();
    const key = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1] || "";
    return Response.json(await changeTrial((await params).id, payload?.action, payload?.revision, key), noStore);
  } catch (error) { return trialFailure(error); }
}
