"use client";
import { useState, type FormEvent } from "react";
import "./storm-pm-link.css";

export default function StormPmLink({eventId}: {eventId:string}) {
  const [links, setLinks] = useState<string[] | null>(null);
  const [jobKey, setJobKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  async function request(update: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const url = "/api/integrations/storm-pm/link";
      const response = update
        ? await fetch(url, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({eventId,jobKey})})
        : await fetch(url + "?eventId=" + encodeURIComponent(eventId), {cache:"no-store"});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "GIFF could not load the job link.");
      setLinks(result.jobKeys);
      if (update) setSaved(true);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not reach GIFF. Please try again.");
    } finally { setBusy(false); }
  }
  function link(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void request(true);
  }
  return <details className="storm-pm-link" onToggle={e => { if (e.currentTarget.open) void request(false); }}>
    <summary>STORM PM job link</summary>
    {links?.length ? <p>{saved && <strong>Link saved. </strong>}Linked to {links.join(" and ")}.</p> : links && <form onSubmit={link}>
      <label>Saved PM job key<input value={jobKey} onChange={e => setJobKey(e.target.value)} placeholder="pm:… or onrent:12345" maxLength={64} required disabled={busy}/></label>
      <p>Link this existing GIFF before first opening the job from STORM PM.</p>
      <button type="submit" disabled={busy || !jobKey.trim()}>Link this GIFF</button>
    </form>}
    {busy && <p role="status">Checking the job link…</p>}
    {error && <p role="alert">{error} <button type="button" disabled={busy} onClick={() => void request(false)}>Check again</button></p>}
  </details>;
}
