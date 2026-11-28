import { stormPmExchange } from "@/lib/storm-pm-auth";

export const runtime = "nodejs";
export const preferredRegion = "lhr1";
export function POST(request: Request) { return stormPmExchange(request,false); }
