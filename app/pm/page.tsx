import type { Metadata } from "next";
import PmDashboard from "./pm-dashboard";

export const metadata: Metadata = {
  title: "PM live GIFFs | STORM GIFF",
  description: "Manage every live STORM GIFF and its tasks.",
  robots: { index: false, follow: false },
};

export default async function PmPage({ searchParams }: { searchParams: Promise<{ event?: string | string[] }> }) {
  const { event } = await searchParams;
  const returnEvent = typeof event === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(event) ? event : undefined;
  return <PmDashboard returnEvent={returnEvent} />;
}
