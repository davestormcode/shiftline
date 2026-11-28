import EventView, { eventMetadata, type EventPageProps } from "../event-view";

export const generateMetadata = eventMetadata;
export default function CrewPage({ params }: EventPageProps) {
  return <EventView params={params} view="crew" />;
}
