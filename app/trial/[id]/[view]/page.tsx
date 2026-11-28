import { notFound } from "next/navigation";
import TrialClient from "../../trial-client";
import type { TrialView } from "../../links";

export default async function TrialViewPage({params}: {params:Promise<{id:string;view:string}>}) {
  const { id, view } = await params;
  if (!["pm","crew","landscape","portrait"].includes(view) || !/^[a-f0-9-]{36}$/.test(id)) notFound();
  return <TrialClient id={id} view={view as TrialView}/>;
}
