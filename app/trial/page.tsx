"use client";
import { useState } from "react";
import StormBrand from "../storm-brand";
import { accessDetails, trialLink } from "./links";

export default function TrialStart() {
  const [size, setSize] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function start() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ size }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      window.location.assign(trialLink(window.location.origin, data.id, "pm", accessDetails().access, data.pmToken));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open the trial. Please try again.");
      setBusy(false);
    }
  }
  return <main className="trial-start"><header><StormBrand /></header><section>
    <p className="trial-kicker">On-site crew board</p><h1>ELT build trial</h1>
    <p>Set the build order for Monday evening, then switch to Tuesday morning when the crew can start the final jobs.</p>
    <fieldset disabled={busy}><legend>Jobs on Monday’s list</legend><div>
      {[10, 30, 60].map(n => <button key={n} type="button" aria-pressed={size === n} onClick={() => setSize(n)}>{n}</button>)}
    </div></fieldset>
    <button className="trial-launch" disabled={busy} onClick={start}>{busy ? "Opening…" : "Start a new trial"}</button>
    <p className="trial-hint">Each trial starts with its own PM page, crew link and two screen links.</p>
    {error && <p role="alert">{error}</p>}
  </section></main>;
}
