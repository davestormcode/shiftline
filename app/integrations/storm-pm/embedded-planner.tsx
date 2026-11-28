"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveShiftSnapshot } from "@/lib/live-shift";
import { hasPlannerDraft } from "@/lib/planner-drafts";
import type { TrialAction } from "@/app/trial/model";
import PmPanel from "@/app/trial/pm-panel";
import EventInfo from "@/app/events/event-info";
import { usePmBridge } from "./use-pm-bridge";
import "./embedded.css";

export function Unavailable({ pmOrigin, jobKey }: { pmOrigin?: string; jobKey?: string }) {
  const error = "This planner could not be opened. Reopen the job in STORM PM.";
  useEffect(() => {
    if (pmOrigin && jobKey && window.parent !== window) {
      window.parent.postMessage({ type: "storm-giff:ready", jobKey, available: false, error }, pmOrigin);
    }
  }, [pmOrigin, jobKey]);
  return <main className="embedded-status" role="status">{error}</main>;
}

type Props = { eventId: string; jobKey: string; pmOrigin: string; expiresAt: number; initial: LiveShiftSnapshot; crewUrl: string };
type Hold = "conflict" | "uncertain" | null;
export default function EmbeddedPlanner({ eventId, jobKey, pmOrigin, expiresAt, initial, crewUrl }: Props) {
  const [data, setData] = useState(initial);
  const [editorVersion, setEditorVersion] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hold, setHold] = useState<Hold>(null);
  const [offline, setOffline] = useState(false);
  const editor = useRef<HTMLDivElement>(null);
  const saving = useRef(false);
  const writeHold = useRef<Hold>(null);
  const canLeave = useCallback(() => !saving.current && !writeHold.current && !hasPlannerDraft(editor.current), []);
  const { session, renew } = usePmBridge({ eventId, jobKey, pmOrigin, expiresAt, canLeave });
  const endpoint = `/integrations/storm-pm/events/${encodeURIComponent(eventId)}/board`;
  const accept = useCallback((fresh: LiveShiftSnapshot) => setData(old => old.revision < fresh.revision
    || (old.revision === fresh.revision && JSON.stringify(old.board.departments) !== JSON.stringify(fresh.board.departments)) ? fresh : old), []);
  const checkDraft = useCallback(() => setDirty(hasPlannerDraft(editor.current)), []);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch(endpoint, { cache: "no-store", signal });
    if (response.status === 401) { renew(); return; }
    if (!response.ok) throw new Error("The saved board is unavailable.");
    const next = await response.json() as LiveShiftSnapshot;
    if (!signal?.aborted && canLeave()) accept(next);
  }, [accept, canLeave, endpoint, renew]);

  useEffect(() => {
    const root = editor.current;
    if (!root) return;
    const observer = new MutationObserver(checkDraft);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["value", "checked"] });
    return () => observer.disconnect();
  }, [checkDraft]);
  useEffect(() => {
    if (session !== "connected") return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        if (!document.hidden && canLeave()) {
          await refresh(AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]));
          if (!controller.signal.aborted) setOffline(false);
        }
      } catch { if (!controller.signal.aborted) setOffline(true); }
      if (!controller.signal.aborted) timer = setTimeout(poll, 5000);
    }
    timer = setTimeout(poll, 5000);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [session, canLeave, refresh]);

  function holdForReview(reason: Hold) { writeHold.current = reason; setHold(reason); }
  async function send(action: TrialAction) {
    if (saving.current || writeHold.current || session !== "connected") throw new Error("Check the planner status before saving.");
    saving.current = true;
    setBusy(true);
    try {
      let response: Response;
      let receipt;
      try {
        response = await fetch(endpoint, {
          method: "PATCH", headers: { "content-type": "application/json" },
          body: JSON.stringify({ revision: data.revision, action }), cache: "no-store", signal: AbortSignal.timeout(20000),
        });
        receipt = await response.json();
        if (response.status >= 500) throw new Error();
      } catch {
        holdForReview("uncertain");
        throw new Error("GIFF could not confirm the save. Check the saved jobs before entering it again.");
      }
      if (response.status === 401) {
        renew();
        throw new Error("Your edit is still here. Press Save again once GIFF reconnects.");
      }
      if (response.status === 409) holdForReview("conflict");
      if (!response.ok) throw new Error(receipt.error || "GIFF could not save that change.");
      accept(receipt);
      setOffline(false);
      return (receipt as LiveShiftSnapshot).board;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function discard() {
    if (saving.current || !window.confirm("Discard the edits in this planner and show the last saved jobs?")) return;
    holdForReview(null);
    setEditorVersion(v => v + 1);
    setDirty(false);
    if (session === "connected") {
      // Bypass draft detection only after explicitly discarding the editor.
      try {
        const res = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(12000) });
        if (res.status === 401) { renew(); return; }
        if (!res.ok) throw new Error();
        accept(await res.json());
        setOffline(false);
      } catch { setOffline(true); }
    }
  }
  const status = session === "renewing" ? "Reconnecting this planner to STORM PM…" :
    session === "unavailable" ? "GIFF could not reconnect. Your edits are still here." :
    hold === "conflict" ? "The event changed while you were editing. Review the saved jobs before continuing." :
    hold === "uncertain" ? "GIFF could not confirm your last save. Review the saved jobs before continuing." :
    offline ? "Showing the last saved board. GIFF will check for updates again." :
    dirty ? "Unsaved changes" : "";
  return <div className="embedded-planner">
    {status && <div key="status" className="embedded-status" role="status"><span>{status}</span>
      {session === "unavailable" && <button onClick={() => renew(true)}>Reconnect</button>}
      {hold && <a href={crewUrl} target="_blank" rel="noreferrer">View saved jobs</a>}
      {(dirty || hold) && <button disabled={busy} onClick={discard}>Discard edits</button>}
    </div>}
    <div key="editor" ref={editor} onInput={checkDraft} onChange={checkDraft}>
      <PmPanel key={editorVersion} board={data.board} busy={busy || data.archived || !!hold || session !== "connected"}
        readyBy={data.departureAt} archived={data.archived}
        send={send} trackDrafts links={{crew:crewUrl, landscape:crewUrl + "/presentation", portrait:crewUrl + "/display"}}
        eventInfo={<EventInfo archived={data.archived} pmName={data.pmName} departureAt={data.departureAt}/>} />
    </div>
  </div>;
}
