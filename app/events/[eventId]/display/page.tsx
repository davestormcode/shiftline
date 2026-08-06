import type { Metadata } from "next";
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
  return <DigitalDisplay key={eventId} eventId={eventId} />;
}
