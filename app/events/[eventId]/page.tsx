import type { Metadata } from "next";
import ShiftBoard from "../../shift-board";

type EventPageProps = {
  params: Promise<{ eventId: string }>;
};

export const metadata: Metadata = {
  title: "Private GIFF | STORM GIFF",
  robots: { index: false, follow: false },
};

export default async function EventPage({ params }: EventPageProps) {
  const { eventId } = await params;
  return <ShiftBoard key={eventId} eventId={eventId} />;
}
