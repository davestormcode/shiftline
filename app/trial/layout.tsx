import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { trialEnabled } from "@/lib/trial-store";
import "./trial.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "STORM GIFF | ELT build trial",
  description: "Crew jobs, shift progress and event controls for the ELT build trial.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
  openGraph: null,
  twitter: null,
};
export default function TrialLayout({children}: {children: React.ReactNode}) {
  if (!trialEnabled()) notFound();
  return <div className="trial-shell">{children}</div>;
}
