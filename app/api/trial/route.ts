import { createTrial, trialFailure } from "@/lib/trial-store";
import { TrialInputError } from "@/app/trial/model";

export async function POST(request: Request) {
  try {
    const size = (await request.json())?.size;
    if (size !== 10 && size !== 30 && size !== 60) throw new TrialInputError("Choose 10, 30 or 60 Monday jobs.");
    return Response.json(await createTrial(size), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return trialFailure(error); }
}
