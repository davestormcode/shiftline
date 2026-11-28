"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import AccessibleModal from "../accessible-modal";
import StormBrand from "../storm-brand";
import { progress, type TrialAction, type TrialBoard, type TrialTask } from "./model";
import { ANYONE, departmentOptions, matchesDepartment } from "@/lib/departments";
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
            <span className="tc-department-tag">{task.department || ANYONE}</span>
            <p>
              {task.location && <span>{task.location}</span>}
              <span>{task.people} {task.people === 1 ? "person" : "people"} · {durationLabel(task.hours)}</span>
              {task.done && task.completedBy && <span>Done by {task.completedBy}</span>}
              {task.assignee && <span>Assigned to {task.assignee}</span>}
              {task.priority === "high" && <span>High priority</span>}
              {task.waiting && task.blockedReason && <span>Waiting · {task.blockedReason}</span>}
            </p>
            {task.details?.trim() && <details className="tc-job-details">
              <summary aria-label={`More info about ${task.title}`}>More info</summary>
              <p>{task.details}</p>
            </details>}
          </div>
          {onComplete && (
            <button type="button" className="tc-done" disabled={busy}
              aria-label={`Complete ${task.title}`} aria-haspopup="dialog" onClick={() => onComplete(task)}>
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
  const [department, setDepartment] = useState("");
  const [includeAnyone, setIncludeAnyone] = useState(true);
  const [announcement, setAnnouncement] = useState("");
  const [selectedTask, setSelectedTask] = useState<TrialTask | null>(null);
  const [name, setName] = useState("");
  const [saveError, setSaveError] = useState("");
  const submitting = useRef(false);
  const day = board.days.find(item => item.id === previewDay) ?? board.days.find(item => item.id === board.activeDay);
  if (!day) return <p className="tc-empty">The PM hasn’t added a shift yet.</p>;

  const active = day.id === board.activeDay;
  const summary = progress(board, day.id);
  const shiftTasks = board.tasks.filter(task => task.day === day.id);
  const canSearch = shiftTasks.length >= 12;
  const search = canSearch ? query.trim().toLocaleLowerCase("en-GB") : "";
  const departments = departmentOptions([...board.tasks.map(task => task.department), department]);
  const matches = shiftTasks.filter(task => matchesDepartment(task, department, includeAnyone)
    && `${task.title} ${task.location}`.toLocaleLowerCase("en-GB").includes(search));
  const ready = matches.filter(task => !task.waiting && !task.done);
  const waiting = matches.filter(task => task.waiting && !task.done);
  const done = matches.filter(task => task.done);
  const currentTask = selectedTask && board.tasks.find(task => task.id === selectedTask.id);
  const taskChanged = currentTask && currentTask.version !== selectedTask?.version;
  const canComplete = active && !readOnly && currentTask && !currentTask.done && !currentTask.waiting && !taskChanged
    && currentTask.day === board.activeDay && selectedTask?.day === board.activeDay;

  function selectDay(id: string) {
    setPreviewDay(id === board.activeDay ? null : id);
    setQuery("");
    setAnnouncement("");
  }

  function openConfirmation(task: TrialTask) {
    setName("");
    setSaveError("");
    setAnnouncement("");
    setSelectedTask(task);
  }

  function closeConfirmation() {
    if (!submitting.current) setSelectedTask(null);
  }

  async function complete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const completedBy = name.trim();
    if (!selectedTask || !canComplete || !completedBy || busy || submitting.current) return;
    submitting.current = true;
    setSaveError("");
    try {
      await send({ type: "complete", id: selectedTask.id, completedBy, taskVersion: selectedTask.version ?? "" });
      setSelectedTask(null);
      setAnnouncement(`${selectedTask.title} marked done.`);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not confirm completion. Please try again.");
    } finally {
      submitting.current = false;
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

        <div className="tc-filters">
          <label className="tc-department-filter">Department
            <select value={department} onChange={event => setDepartment(event.target.value)}>
              <option value="">All departments</option>
              {departments.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          {department && department !== ANYONE && <label className="tc-include-anyone">
            <input type="checkbox" checked={includeAnyone} onChange={event => setIncludeAnyone(event.target.checked)} /> Include Anyone jobs
          </label>}
          {department && <div className="tc-filter-summary">
            <span role="status">{matches.length} {matches.length === 1 ? "job" : "jobs"} shown{department !== ANYONE && includeAnyone ? ` · ${department} and Anyone` : ` · ${department}`}</span>
            <button type="button" onClick={() => setDepartment("")}>Clear filter</button>
          </div>}
        </div>
        {canSearch && <input type="search" className="tc-search" aria-label="Find a job or location" placeholder="Find a job or location" value={query} onChange={event => setQuery(event.target.value)} />}
        <section className="tc-section" aria-label={active ? "Ready to do" : "Planned jobs"}>
          <div className="tc-heading"><h2>{active ? "Ready to do" : "Planned jobs"}</h2><span>{ready.length}</span></div>
          {ready.length > 0 ? <JobList tasks={ready} onComplete={active && !readOnly ? openConfirmation : undefined} busy={busy} /> : (
            <p className="tc-empty">{search || department ? "No matching jobs ready in this list. Check the waiting or completed jobs, or change the filters." : summary.total === 0 ? "The PM hasn’t added any jobs to this shift yet." : summary.remaining === 0 ? "Shift complete. Thanks, team." : "The remaining jobs are waiting for the PM to release them."}</p>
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
      {selectedTask && <AccessibleModal className="tc-confirm" labelledBy="tc-confirm-title tc-confirm-job" onClose={closeConfirmation}>
        <h2 id="tc-confirm-title">Mark this job as done?</h2>
        <p id="tc-confirm-job"><strong>{currentTask?.title ?? selectedTask.title}</strong></p>
        <form onSubmit={complete} aria-busy={busy}>
          {canComplete ? <>
            <label htmlFor="tc-confirm-name">Your name</label>
            <input id="tc-confirm-name" name="completedBy" autoComplete="name" autoCapitalize="words" enterKeyHint="done"
              required maxLength={80} value={name} readOnly={busy} onChange={event => setName(event.target.value)} />
          </> : <p role="status">{currentTask?.done
            ? `Already marked done${currentTask.completedBy ? ` by ${currentTask.completedBy}` : ""}.`
            : taskChanged ? "This job has changed. Close this box and review it again." : "This job is no longer available on the live shift."}</p>}
          {saveError && <p role="alert">{saveError}</p>}
          <div className="tc-confirm-actions">
            <button type="button" disabled={busy} onClick={closeConfirmation}>{canComplete ? "Cancel" : "Close"}</button>
            {canComplete && <button type="submit" disabled={busy || !name.trim()}>{busy ? "Saving…" : "Confirm completion"}</button>}
          </div>
        </form>
      </AccessibleModal>}
    </div>
  );
}
