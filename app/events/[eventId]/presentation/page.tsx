import EventView, { eventMetadata, type EventPageProps } from "../../event-view";

export const generateMetadata = eventMetadata;
export default function PresentationPage({ params }: EventPageProps) {
  return <EventView params={params} view="landscape" />;
}
