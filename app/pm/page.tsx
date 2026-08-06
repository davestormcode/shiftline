import type { Metadata } from "next";
import PmDashboard from "./pm-dashboard";

export const metadata: Metadata = {
  title: "PM live GIFFs | STORM GIFF",
  description: "Manage every live STORM GIFF and its tasks.",
  robots: { index: false, follow: false },
};

export default function PmPage() {
  return <PmDashboard />;
}
