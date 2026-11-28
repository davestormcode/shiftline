import EventView, { eventMetadata, type EventPageProps } from "../../event-view";

export const generateMetadata = eventMetadata;
export default function DigitalDisplayPage({ params }: EventPageProps) {
  return <EventView params={params} view="portrait" />;
}
