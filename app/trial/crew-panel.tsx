"use client";

import { useState, type ReactNode } from "react";
import StormBrand from "../storm-brand";
import { progress, type TrialAction, type TrialBoard, type TrialTask } from "./model";
import "./crew-panel.css";

type CrewPanelProps = {
  board: TrialBoard;
  send: (action: TrialAction) => Promise<unknown>;
  busy: boolean;
  readOnly?: boolean;
  pmHref?: string;
  eventInfo?: ReactNode;
};

function durationLabel(hours: number) {
  const minutes = Math.round(hours * 60);
  if (minutes < 60) return `${minutes} min`;
  const remainder = minutes % 60;
  return `${Math.floor(minutes / 60)} hr${remainder ? ` ${remainder} min` : ""}`;
}

function JobList({ tasks, onComplete, busy = false }: {
  tasks: TrialTask[];
  onComplete?: (task: TrialTask) => void;
  busy?: boolean;
}) {
  return (
    <ol className="tc-jobs">
      {tasks.map(task => (
        <li key={task.id}>
          <div className="tc-job-content">
            <strong>{task.title}</strong>
            {task.details && <p>{task.details}</p>}
            <p>
              {task.location && <span>{task.location}</span>}
              <span>{task.people} {task.people === 1 ? "person" : "people"} · {durationLabel(task.hours)}</span>
              {task.done && task.completedBy && <span>Done by {task.completedBy}</span>}
              {task.assignee && <span>Assigned to {task.assignee}</span>}
              {task.priority === "high" && <span>High priority</span>}
              {task.waiting && task.blockedReason && <span>Waiting · {task.blockedReason}</span>}
            </p>
          </div>
          {onComplete && (
            <button type="button" className="tc-done" disabled={busy}
              aria-label={`Complete ${task.title}`} onClick={() => onComplete(task)}>
              <span aria-hidden="true">✓</span> Done
            </button>
          )}
        </li>
      ))}
    </ol>
  );
}

export default function CrewPanel({ board, send, busy, readOnly, pmHref, eventInfo }: CrewPanelProps) {
  const [previewDay, setPreviewDay] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const day = board.days.find(item => item.id === previewDay) ?? board.days.find(item => item.id === board.activeDay);
  if (!day) return <p className="tc-empty">The PM hasn’t added a shift yet.</p>;

  const active = day.id === board.activeDay;
  const summary = progress(board, day.id);
  const shiftTasks = board.tasks.filter(task => task.day === day.id);
  const canSearch = shiftTasks.length >= 12;
  const search = canSearch ? query.trim().toLocaleLowerCase("en-GB") : "";
  const matches = shiftTasks.filter(task => `${task.title} ${task.location}`.toLocaleLowerCase("en-GB").includes(search));
  const ready = matches.filter(task => !task.waiting && !task.done);
  const waiting = matches.filter(task => task.waiting && !task.done);
  const done = matches.filter(task => task.done);

  function selectDay(id: string) {
    setPreviewDay(id === board.activeDay ? null : id);
    setQuery("");
    setAnnouncement("");
  }

  async function complete(task: TrialTask) {
    try {
      await send({ type: "complete", id: task.id, initials: "" });
      setAnnouncement(`${task.title} marked done.`);
    } catch {
      // The shared board displays the save error and keeps the job in the list.
    }
  }

  return (
    <div className="tc-shell">
      <header className="tc-top"><div className="tc-wrap"><StormBrand /><span>Crew view</span></div></header>
      <div className="tc-wrap tc-main">
        <h1>{board.name}</h1>
        {eventInfo}
        <label className="tc-shift">
          <span>Shift</span>
          <select value={day.id} onChange={event => selectDay(event.target.value)}>
            {board.days.map(item => <option key={item.id} value={item.id}>{item.label}{item.id === board.activeDay ? " (live)" : ""}</option>)}
          </select>
        </label>
        {!active && <div className="tc-preview"><span>You’re previewing this shift.</span><button type="button" onClick={() => selectDay(board.activeDay)}>Back to live shift</button></div>}

        <section className="tc-progress" aria-label="Shift progress">
          <div><h2>Shift progress</h2><strong>{summary.percent}%</strong></div>
          <progress value={summary.percent} max={100} aria-label="Planned work complete" />
          <p><b>{summary.done} of {summary.total} jobs done</b><span>{summary.remaining} left</span></p>
        </section>
        <span className="tc-sr" role="status">{announcement}</span>

        {canSearch && <input type="search" className="tc-search" aria-label="Find a job or location" placeholder="Find a job or location" value={query} onChange={event => setQuery(event.target.value)} />}
        <section className="tc-section" aria-label={active ? "Ready to do" : "Planned jobs"}>
          <div className="tc-heading"><h2>{active ? "Ready to do" : "Planned jobs"}</h2><span>{ready.length}</span></div>
          {ready.length > 0 ? <JobList tasks={ready} onComplete={active && !readOnly ? complete : undefined} busy={busy} /> : (
            <p className="tc-empty">{search ? "No matching jobs in this list." : summary.total === 0 ? "The PM hasn’t added any jobs to this shift yet." : summary.remaining === 0 ? "Shift complete. Thanks, team." : "The remaining jobs are waiting for the PM to release them."}</p>
          )}
        </section>

        {waiting.length > 0 && <section className="tc-section tc-waiting" aria-label="Waiting">
          <div className="tc-heading"><h2>Waiting</h2><span>{waiting.length}</span></div>
          <JobList tasks={waiting} />
        </section>}
        {done.length > 0 && <details className="tc-section tc-completed" key={`${day.id}-${Boolean(search)}`} open={search ? true : undefined}>
          <summary>Completed <span>{done.length}</span></summary>
          <JobList tasks={done} />
        </details>}
        {pmHref && <a className="tc-pm-link" href={pmHref}>Event PM control</a>}
      </div>
    </div>
  );
}
