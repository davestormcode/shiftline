import type { Metadata } from "next";
import { headers } from "next/headers";
import DigitalDisplay from "../../../digital-display";

type DigitalDisplayPageProps = {
  params: Promise<{ eventId: string }>;
};

export const metadata: Metadata = {
  title: "Digital display | STORM GIFF",
  robots: { index: false, follow: false },
};

export default async function DigitalDisplayPage({ params }: DigitalDisplayPageProps) {
  const { eventId } = await params;
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") ?? "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const crewUrl = `${protocol}://${host}/events/${eventId}`;

  return <DigitalDisplay key={eventId} crewUrl={crewUrl} eventId={eventId} />;
}
