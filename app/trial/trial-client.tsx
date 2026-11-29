"use client";
import { useCallback, useEffect, useState } from "react";
import PmPanel from "./pm-panel";
import CrewPanel from "./crew-panel";
import DisplayPanel from "./display-panel";
import { accessDetails, trialLink, type TrialView } from "./links";
import type { TrialAction, TrialBoard } from "./model";
import EventInfo from "../events/event-info";

type Snapshot = {board:TrialBoard; revision:number; archived?:boolean; pmName?:string; departureAt?:string|null};
type Props = { id: string; view: TrialView; initial?: Snapshot | null; liveCrewUrl?: string };
export default function BoardClient({ id, view, initial = null, liveCrewUrl }: Props) {
  const [data, setData] = useState<Snapshot | null>(initial);
  const [connection, setConnection] = useState("");
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  const session = data && !liveCrewUrl ? { origin: window.location.origin, ...accessDetails() } : null;
  const endpoint = `/api/${liveCrewUrl ? "shifts" : "trial"}/${encodeURIComponent(id)}`;
  const accept = useCallback((next: Snapshot) => setData(old => !old || old.revision < next.revision
    || (old.revision === next.revision && JSON.stringify(old.board.departments) !== JSON.stringify(next.board.departments)) ? next : old), []);
  const reload = useCallback(async (signal?: AbortSignal) => {
    const res = await fetch(endpoint, {cache:"no-store", signal});
    const next = await res.json();
    if (res.status === 404 && !signal?.aborted) setData(null);
    if (!res.ok) throw new Error(next.error || "Could not load the event board.");
    if (!signal?.aborted) { accept(next); setConnection(""); }
  }, [endpoint, accept]);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try { if (!document.hidden) await reload(controller.signal); }
      catch (e) { if (!controller.signal.aborted) setConnection(e instanceof Error ? e.message : "Trying to reconnect…"); }
      if (!controller.signal.aborted) timer = setTimeout(poll, liveCrewUrl ? 5000 : 3000);
    }
    if (initial) timer = setTimeout(poll, 5000);
    else void poll();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [reload, initial, liveCrewUrl]);
  async function send(action: TrialAction): Promise<TrialBoard> {
    if (!data) throw new Error("Wait for the board to load.");
    setSaveError(""); setBusy(true);
    try {
      const headers: Record<string,string> = { "Content-Type": "application/json" };
      if (view === "pm" && session?.key) headers.Authorization = `Bearer ${session.key}`;
      const res = await fetch(endpoint, { method:"PATCH", headers, body:JSON.stringify({ action, revision:data.revision }) });
      const next = await res.json();
      if (!res.ok) {
        if (liveCrewUrl && view === "pm" && res.status === 401) window.location.assign(`/pm?event=${encodeURIComponent(id)}`);
        if (res.status === 409) await reload();
        throw new Error(next.error || "Could not save the change.");
      }
      accept(next);
      return next.board;
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save. Please try again.");
      throw error;
    } finally { setBusy(false); }
  }
  if (!data || (!liveCrewUrl && !session)) return <main className="trial-status" role="status">{connection || "Loading the crew board…"}</main>;
  const links = liveCrewUrl ? {crew:liveCrewUrl,landscape:`${liveCrewUrl}/presentation`,portrait:`${liveCrewUrl}/display`} : {
    crew:trialLink(session!.origin,id,"crew",session!.access),
    landscape:trialLink(session!.origin,id,"landscape",session!.access),
    portrait:trialLink(session!.origin,id,"portrait",session!.access),
  };
  if (!liveCrewUrl && view === "pm" && !session?.key) return <main className="trial-status">Open the private PM link for this event. <a href={links.crew}>Go to crew board</a></main>;
  const readyBy = (liveCrewUrl ? data.departureAt : data.board.readyBy) ?? null;
  const info = <EventInfo archived={data.archived} pmName={data.pmName} departureAt={readyBy}/>;
  return <>{(connection || saveError) && <div className="trial-alert" role="alert">{saveError || `Last saved board shown. ${connection}`}{saveError && <button onClick={() => setSaveError("")} aria-label="Dismiss message">×</button>}</div>}
    {view === "pm" ? <PmPanel board={data.board} busy={busy || !!data.archived} send={send} links={links} eventInfo={info}
      readyBy={readyBy} archived={data.archived} dashboardHref={liveCrewUrl ? `/pm#event-${id}` : undefined}/> :
      view === "crew" ? <CrewPanel board={data.board} busy={busy} send={send} readOnly={data.archived} eventInfo={info} pmHref={liveCrewUrl ? `${liveCrewUrl}/pm` : undefined}/> :
      <DisplayPanel board={data.board} orientation={view} crewUrl={links.crew} departureAt={readyBy}/>}
  </>;
}
