import type { Metadata } from "next";
import PmDashboard from "./pm-dashboard";

export const metadata: Metadata = {
  title: "PM live events | STORM Shiftline",
  description: "Manage every live STORM Shiftline event and its jobs.",
  robots: { index: false, follow: false },
};

export default function PmPage() {
  return <PmDashboard />;
}
