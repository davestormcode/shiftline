import type { Metadata } from "next";
import { readLiveShift } from "@/lib/live-shift";
import { getStormPmSession } from "@/lib/storm-pm-auth";
import { getStormPmConfig } from "@/lib/storm-pm-contract";
import EmbeddedPlanner, { Unavailable } from "../../embedded-planner";

export const dynamic = "force-dynamic";
export const preferredRegion = "lhr1";
export const metadata: Metadata = {
  title: "Event planner | STORM GIFF",
  description: "Event planning through STORM PM.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  openGraph: null,
  twitter: null,
};

export default async function EmbeddedEvent({ params }: { params: Promise<{id: string}> }) {
  const { id } = await params;
  const config = getStormPmConfig();
  const session = config && await getStormPmSession(id);
  if (!session) return <Unavailable />;
  const board = await readLiveShift(id).catch(() => null);
  if (!board) return <Unavailable pmOrigin={session.pmOrigin} jobKey={session.jobKey} />;
  return <EmbeddedPlanner eventId={id} initial={board} crewUrl={config.giffOrigin + "/events/" + id}
    pmOrigin={session.pmOrigin} jobKey={session.jobKey} expiresAt={session.expiresAt} />;
}
