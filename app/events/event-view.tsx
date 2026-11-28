import { cache } from "react";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { hasPmSession } from "@/lib/pm-auth";
import { LiveShiftError, readLiveShift } from "@/lib/live-shift";
import { getStormPmConfig } from "@/lib/storm-pm-contract";
import StormPmLink from "./storm-pm-link";
import BoardClient from "../trial/trial-client";
import type { TrialView } from "../trial/links";
import "../trial/trial.css";

export type EventPageProps = { params: Promise<{ eventId: string }> };
const eventBoard = cache(async (id: string) => {
  try {
    return await readLiveShift(id);
  } catch (error) {
    if (error instanceof LiveShiftError && error.status === 404) notFound();
    // An unavailable store can recover while the board is open. The client retries.
    return null;
  }
});

export async function eventMetadata({ params }: EventPageProps): Promise<Metadata> {
  const { eventId } = await params;
  const data = await eventBoard(eventId);
  return {
    title: data ? `${data.board.name} | STORM GIFF` : "Event board | STORM GIFF",
    description: "Live event running order and crew progress.",
    robots: { index: false, follow: false },
    referrer: "no-referrer",
    openGraph: null,
    twitter: null,
  };
}

export default async function EventView({ params, view }: EventPageProps & { view: TrialView }) {
  const { eventId } = await params;
  if (view === "pm" && !(await hasPmSession())) redirect(`/pm?event=${encodeURIComponent(eventId)}`);
  const request = await headers();
  const host = request.get("host") || "localhost:3000";
  const protocol = request.get("x-forwarded-proto") === "https" || !/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "https" : "http";
  const crewUrl = `${protocol}://${host}/events/${encodeURIComponent(eventId)}`;
  const initial = await eventBoard(eventId);
  return <>
    <BoardClient key={eventId + view} id={eventId} view={view} liveCrewUrl={crewUrl} initial={initial} />
    {view === "pm" && initial && !initial.archived && getStormPmConfig() && <StormPmLink eventId={eventId} />}
  </>;
}
