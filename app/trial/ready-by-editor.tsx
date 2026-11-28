"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { isoToLondonInput } from "@/lib/london-time";
import { registerDraftForm } from "@/lib/planner-drafts";

type Props = {
  readyBy: string | null;
  busy: boolean;
  trackDrafts: boolean;
  onSave: (value: string) => Promise<unknown>;
};

export default function ReadyByEditor({ readyBy, busy, trackDrafts, onSave }: Props) {
  const [edit, setEdit] = useState<{ original: string; value: string } | null>(null);
  const [error, setError] = useState("");
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  const current = isoToLondonInput(readyBy);
  const dirty = edit !== null && edit.original !== edit.value;
  const conflict = edit !== null && current !== edit.original;
  const editing = edit !== null;

  useEffect(() => {
    if (!editing || trackDrafts) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty || input.current?.validity.badInput) { event.preventDefault(); event.returnValue = ""; }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [editing, dirty, trackDrafts]);

  function close() {
    setError("");
    setEdit(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!edit || !dirty || conflict || busy || saving.current) return;
    saving.current = true;
    setError("");
    try {
      await onSave(edit.value);
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the ready-by time. Please try again.");
    } finally { saving.current = false; }
  }

  if (!edit) return <button type="button" ref={trigger} className="tpm-ready-trigger" disabled={busy}
    onClick={() => setEdit({ original: current, value: current })}>{current ? "Edit ready-by time" : "Set ready-by time"}</button>;

  return <form className="tpm-ready-editor" ref={trackDrafts ? registerDraftForm : undefined} onSubmit={save}
    aria-label="Edit ready-by time" onKeyDown={e => { if (e.key === "Escape" && !busy) { e.preventDefault(); close(); } }}>
    <label>Ready by (UK time)
      <input ref={input} name="readyBy" type="datetime-local" autoFocus value={edit.value} disabled={busy}
        onChange={e => { setEdit({ ...edit, value: e.target.value }); setError(""); }} />
    </label>
    <button type="submit" className="tpm-primary" disabled={busy || !dirty || conflict}>Save time</button>
    <button type="button" disabled={busy || !edit.value} onClick={() => { setEdit({ ...edit, value: "" }); setError(""); }}>Clear</button>
    <button type="button" disabled={busy} onClick={close}>Cancel</button>
    {(conflict || error) && <p className="tpm-error" role="alert">{conflict ? "The saved ready-by time has changed. Cancel to see the new time." : error}</p>}
  </form>;
}
