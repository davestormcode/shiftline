"use client";
import { useCallback, useEffect, useState } from "react";
import PmPanel from "./pm-panel";
import CrewPanel from "./crew-panel";
import DisplayPanel from "./display-panel";
import { accessDetails, trialLink, type TrialView } from "./links";
import type { TrialAction, TrialBoard } from "./model";

type Snapshot = {board:TrialBoard; revision:number};
export default function TrialClient({ id, view }: { id: string; view: TrialView }) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [connection, setConnection] = useState("");
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  const session = data ? { origin: window.location.origin, ...accessDetails() } : null;
  const accept = useCallback((next: Snapshot) => setData(old => !old || old.revision < next.revision ? next : old), []);
  const reload = useCallback(async (signal?: AbortSignal) => {
    const res = await fetch(`/api/trial/${id}`, {cache:"no-store", signal});
    const next = await res.json();
    if (!res.ok) throw new Error(next.error || "Could not load the trial board.");
    if (!signal?.aborted) { accept(next); setConnection(""); }
  }, [id, accept]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try { await reload(controller.signal); }
      catch (e) { if (!controller.signal.aborted) setConnection(e instanceof Error ? e.message : "Trying to reconnect…"); }
      if (!controller.signal.aborted) timer = setTimeout(poll, 3000);
    }
    void poll();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [reload]);
  async function send(action: TrialAction) {
    if (!data || !session) throw new Error("Wait for the board to load.");
    setSaveError(""); setBusy(true);
    try {
      const headers: Record<string,string> = { "Content-Type": "application/json" };
      if (view === "pm" && session.key) headers.Authorization = `Bearer ${session.key}`;
      const res = await fetch(`/api/trial/${id}`, { method:"PATCH", headers, body:JSON.stringify({ action, revision:data.revision }) });
      const next = await res.json();
      if (!res.ok) {
        if (res.status === 409) await reload();
        throw new Error(next.error || "Could not save the change.");
      }
      accept(next);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save. Please try again.");
      throw error;
    } finally { setBusy(false); }
  }
  if (!session || !data) return <main className="trial-status" role="status">{connection || "Loading the crew board…"}</main>;
  const link = (v: TrialView) => trialLink(session.origin,id,v,session.access);
  const links = {crew:link("crew"),landscape:link("landscape"),portrait:link("portrait")};
  if (view === "pm" && !session.key) return <main className="trial-status">Open the private PM link for this event. <a href={links.crew}>Go to crew board</a></main>;
  return <>{(connection || saveError) && <div className="trial-alert" role="alert">{saveError || `Last saved board shown. ${connection}`}{saveError && <button onClick={() => setSaveError("")} aria-label="Dismiss message">×</button>}</div>}
    {view === "pm" ? <PmPanel board={data.board} busy={busy} send={send} links={links}/> :
      view === "crew" ? <CrewPanel board={data.board} busy={busy} send={send}/> :
      <DisplayPanel board={data.board} orientation={view} crewUrl={links.crew}/>}
  </>;
}
