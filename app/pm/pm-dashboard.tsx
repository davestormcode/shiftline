"use client";

import Link from "next/link";
import { DragEvent, FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import StormBrand from "../storm-brand";
import ThemeToggle from "../theme-toggle";

type JobPriority = "high" | "normal" | "low";

type ManagedJob = {
  id: string;
  title: string;
  details: string;
  priority: JobPriority;
  assignee: string | null;
  done: boolean;
  completedBy: string | null;
  createdAt: string;
};

type ManagedEvent = {
  id: string;
  name: string;
  pmName: string;
  createdAt: string;
  jobs: ManagedJob[];
};

type JobToDelete = {
  eventId: string;
  eventName: string;
  jobId: string;
  title: string;
};

type EventToDelete = {
  eventId: string;
  name: string;
  taskCount: number;
};

type SessionResponse = {
  authenticated?: boolean;
  configured?: boolean;
  error?: string;
};

type EventsResponse = {
  events?: ManagedEvent[];
  createdEvent?: ManagedEvent;
  deletedEventId?: string;
  deletedJobId?: string;
  reorderedJobIds?: string[];
  error?: string;
};

const priorityLabels: Record<JobPriority, string> = {
  high: "High",
  normal: "Standard",
  low: "Low",
};

async function readJson<T>(response: Response) {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Please try again.");
  return data;
}

export default function PmDashboard() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [configured, setConfigured] = useState(true);
  const [events, setEvents] = useState<ManagedEvent[]>([]);
  const [expandedEventIds, setExpandedEventIds] = useState<Set<string>>(() => new Set());
  const [accessCode, setAccessCode] = useState("");
  const [newGiffName, setNewGiffName] = useState("");
  const [newGiffPmName, setNewGiffPmName] = useState("");
  const [busy, setBusy] = useState(false);
  const [reorderingEventId, setReorderingEventId] = useState<string | null>(null);
  const [draggedJob, setDraggedJob] = useState<{ eventId: string; jobId: string } | null>(null);
  const [dragOverJobId, setDragOverJobId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [jobToDelete, setJobToDelete] = useState<JobToDelete | null>(null);
  const [eventToDelete, setEventToDelete] = useState<EventToDelete | null>(null);
  const accessCodeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function openDashboard() {
      try {
        const session = await readJson<SessionResponse>(
          await fetch("/api/pm/session", { cache: "no-store", signal: controller.signal })
        );
        if (controller.signal.aborted) return;
        setConfigured(session.configured !== false);
        setAuthenticated(Boolean(session.authenticated));

        if (session.authenticated) {
          const data = await readJson<EventsResponse>(
            await fetch("/api/pm/events", { cache: "no-store", signal: controller.signal })
          );
          if (!controller.signal.aborted) setEvents(data.events ?? []);
        }
      } catch (reason) {
        if (reason instanceof Error && reason.name !== "AbortError") setError(reason.message);
      }
    }

    void openDashboard();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (authenticated === false) accessCodeRef.current?.focus();
  }, [authenticated]);

  const totals = useMemo(() => {
    let jobs = 0;
    let open = 0;
    for (const liveEvent of events) {
      jobs += liveEvent.jobs.length;
      open += liveEvent.jobs.filter((job) => !job.done).length;
    }
    return { jobs, open };
  }, [events]);

  async function loadEvents() {
    const data = await readJson<EventsResponse>(
      await fetch("/api/pm/events", { cache: "no-store" })
    );
    setEvents(data.events ?? []);
  }

  async function signIn(event: FormEvent) {
    event.preventDefault();
    if (!accessCode.trim()) return;
    setBusy(true);
    setError("");
    try {
      await readJson<SessionResponse>(
        await fetch("/api/pm/session", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ accessCode }),
        })
      );
      setAuthenticated(true);
      setAccessCode("");
      await loadEvents();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    try {
      await readJson<SessionResponse>(
        await fetch("/api/pm/session", { method: "DELETE" })
      );
      setAuthenticated(false);
      setEvents([]);
      setExpandedEventIds(new Set());
      setNewGiffName("");
      setNewGiffPmName("");
      setJobToDelete(null);
      setEventToDelete(null);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function toggleEventTasks(eventId: string) {
    setExpandedEventIds((currentIds) => {
      const nextIds = new Set(currentIds);
      if (nextIds.has(eventId)) nextIds.delete(eventId);
      else nextIds.add(eventId);
      return nextIds;
    });
  }

  async function createGiff(event: FormEvent) {
    event.preventDefault();
    if (!newGiffName.trim() || !newGiffPmName.trim()) return;
    setBusy(true);
    setError("");
    try {
      const data = await readJson<EventsResponse>(
        await fetch("/api/pm/events", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name: newGiffName, pmName: newGiffPmName }),
        })
      );
      const createdEvent = data.createdEvent;
      if (!createdEvent) throw new Error("The GIFF was created without a private link.");
      setEvents((currentEvents) => [createdEvent, ...currentEvents]);
      setNewGiffName("");
      setNewGiffPmName("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteJob() {
    if (!jobToDelete) return;
    setBusy(true);
    setError("");
    try {
      await readJson<EventsResponse>(
        await fetch("/api/pm/events", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ eventId: jobToDelete.eventId, jobId: jobToDelete.jobId }),
        })
      );
      setEvents((currentEvents) => currentEvents.map((liveEvent) =>
        liveEvent.id === jobToDelete.eventId
          ? { ...liveEvent, jobs: liveEvent.jobs.filter((job) => job.id !== jobToDelete.jobId) }
          : liveEvent
      ));
      setJobToDelete(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteGiff() {
    if (!eventToDelete) return;
    setBusy(true);
    setError("");
    try {
      await readJson<EventsResponse>(
        await fetch("/api/pm/events", {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ eventId: eventToDelete.eventId }),
        })
      );
      setEvents((currentEvents) => currentEvents.filter(
        (liveEvent) => liveEvent.id !== eventToDelete.eventId
      ));
      setEventToDelete(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function reorderJob(eventId: string, sourceJobId: string, targetJobId: string) {
    if (sourceJobId === targetJobId || reorderingEventId) return;
    const liveEvent = events.find((candidate) => candidate.id === eventId);
    if (!liveEvent) return;

    const sourceIndex = liveEvent.jobs.findIndex((job) => job.id === sourceJobId);
    const targetIndex = liveEvent.jobs.findIndex((job) => job.id === targetJobId);
    if (sourceIndex < 0 || targetIndex < 0) return;

    const previousJobs = liveEvent.jobs;
    const nextJobs = [...previousJobs];
    const [movedJob] = nextJobs.splice(sourceIndex, 1);
    nextJobs.splice(targetIndex, 0, movedJob);

    setEvents((currentEvents) => currentEvents.map((candidate) =>
      candidate.id === eventId ? { ...candidate, jobs: nextJobs } : candidate
    ));
    setReorderingEventId(eventId);
    setError("");

    try {
      await readJson<EventsResponse>(
        await fetch("/api/pm/events", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ eventId, jobIds: nextJobs.map((job) => job.id) }),
        })
      );
    } catch (reason) {
      setEvents((currentEvents) => currentEvents.map((candidate) =>
        candidate.id === eventId ? { ...candidate, jobs: previousJobs } : candidate
      ));
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setReorderingEventId(null);
    }
  }

  function moveJobWithKeyboard(
    event: KeyboardEvent<HTMLButtonElement>,
    eventId: string,
    jobId: string,
    jobs: ManagedJob[]
  ) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const currentIndex = jobs.findIndex((job) => job.id === jobId);
    const targetIndex = currentIndex + (event.key === "ArrowUp" ? -1 : 1);
    const targetJob = jobs[targetIndex];
    if (targetJob) void reorderJob(eventId, jobId, targetJob.id);
  }

  function startDragging(event: DragEvent<HTMLLIElement>, eventId: string, jobId: string) {
    if (busy || reorderingEventId) {
      event.preventDefault();
      return;
    }
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", jobId);
    event.dataTransfer.setData("application/x-shiftline-event", eventId);
    setDraggedJob({ eventId, jobId });
  }

  function dragOver(event: DragEvent<HTMLLIElement>, eventId: string, jobId: string) {
    const sourceEventId = draggedJob?.eventId || event.dataTransfer.getData("application/x-shiftline-event");
    const sourceJobId = draggedJob?.jobId || event.dataTransfer.getData("text/plain");
    if (sourceEventId !== eventId || !sourceJobId || sourceJobId === jobId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDragOverJobId(jobId);
  }

  function dropJob(event: DragEvent<HTMLLIElement>, eventId: string, targetJobId: string) {
    event.preventDefault();
    const sourceEventId = draggedJob?.eventId || event.dataTransfer.getData("application/x-shiftline-event");
    const sourceJobId = draggedJob?.jobId || event.dataTransfer.getData("text/plain");
    if (sourceEventId === eventId && sourceJobId) {
      void reorderJob(eventId, sourceJobId, targetJobId);
    }
    setDraggedJob(null);
    setDragOverJobId(null);
  }

  return (
    <main className="pm-admin-shell">
      <header className="topbar pm-admin-topbar">
        <Link className="brand" href="/" aria-label="STORM GIFF home">
          <StormBrand />
        </Link>
        <p className="topbar-title">PM control room</p>
        <div className="top-actions">
          <ThemeToggle />
          {authenticated && (
            <button className="share-button" type="button" onClick={signOut} disabled={busy}>
              Sign out
            </button>
          )}
        </div>
      </header>

      <section className="pm-admin-main">
        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")} aria-label="Dismiss message">×</button>
          </div>
        )}

        {authenticated === null ? (
          <div className="pm-admin-loading" role="status"><span className="loading-dot" /> Checking PM access…</div>
        ) : !authenticated ? (
          <section className="pm-login-card">
            <div className="pm-login-mark" aria-hidden="true">PM</div>
            <p className="eyebrow">STORM OPERATIONS</p>
            <h1>PM control room</h1>
            <p>Sign in to see every live GIFF, arrange its tasks and safely remove anything no longer needed.</p>
            {configured ? (
              <form onSubmit={signIn}>
                <label htmlFor="pm-access-code">PM access code</label>
                <input
                  ref={accessCodeRef}
                  id="pm-access-code"
                  type="password"
                  value={accessCode}
                  onChange={(event) => setAccessCode(event.target.value)}
                  autoComplete="current-password"
                  disabled={busy}
                />
                <button className="primary-button" type="submit" disabled={busy || !accessCode.trim()}>
                  {busy ? "Signing in…" : "Open live GIFFs"}<span aria-hidden="true">→</span>
                </button>
              </form>
            ) : (
              <div className="pm-config-note" role="alert">
                Add <code>PM_ACCESS_CODE</code> to the app’s environment variables before using this area.
              </div>
            )}
          </section>
        ) : (
          <>
            <section className="pm-create-giff-bar" aria-labelledby="create-giff-title">
              <div className="pm-create-giff-copy">
                <p className="eyebrow">NEW PRIVATE GIFF</p>
                <h2 id="create-giff-title">Create a GIFF</h2>
              </div>
              <form onSubmit={createGiff}>
                <div>
                  <label htmlFor="new-giff-name">GIFF name</label>
                  <input
                    id="new-giff-name"
                    value={newGiffName}
                    onChange={(event) => setNewGiffName(event.target.value)}
                    placeholder="e.g. Summer Sessions — Friday"
                    maxLength={80}
                    disabled={busy}
                  />
                </div>
                <div>
                  <label htmlFor="new-giff-pm-name">PM name</label>
                  <input
                    id="new-giff-pm-name"
                    value={newGiffPmName}
                    onChange={(event) => setNewGiffPmName(event.target.value)}
                    placeholder="Name of the PM responsible"
                    maxLength={80}
                    autoComplete="name"
                    disabled={busy}
                  />
                </div>
                <button className="primary-button" type="submit" disabled={busy || !newGiffName.trim() || !newGiffPmName.trim()}>
                  {busy ? "Creating…" : "Create GIFF"}<span aria-hidden="true">→</span>
                </button>
              </form>
            </section>

            <section className="pm-dashboard-heading">
              <div>
                <p className="eyebrow">PM CONTROL ROOM</p>
                <h1>Live GIFFs</h1>
                <p>One protected view of every GIFF and every task.</p>
              </div>
              <div className="pm-stat-grid" aria-label="Live GIFF totals">
                <div><strong>{events.length}</strong><span>GIFFs</span></div>
                <div><strong>{totals.jobs}</strong><span>Tasks</span></div>
                <div><strong>{totals.open}</strong><span>Needs doing</span></div>
              </div>
            </section>

            {events.length === 0 ? (
              <section className="pm-events-empty">
                <p className="eyebrow">READY WHEN YOU ARE</p>
                <h2>No live GIFFs yet.</h2>
                <p>Use the creation bar above to start the first private GIFF.</p>
              </section>
            ) : (
              <section className="pm-event-list" aria-label="All live GIFFs">
                {events.map((liveEvent) => {
                  const completed = liveEvent.jobs.filter((job) => job.done).length;
                  const progress = liveEvent.jobs.length
                    ? Math.round((completed / liveEvent.jobs.length) * 100)
                    : 0;
                  const isExpanded = expandedEventIds.has(liveEvent.id);
                  const detailsId = `pm-event-details-${liveEvent.id}`;

                  return (
                    <article className={`pm-event-card ${isExpanded ? "is-expanded" : ""}`} key={liveEvent.id}>
                      <header>
                        <button
                          className="pm-event-toggle"
                          type="button"
                          aria-expanded={isExpanded}
                          aria-controls={detailsId}
                          onClick={() => toggleEventTasks(liveEvent.id)}
                        >
                          <span className="pm-event-toggle-copy">
                            <span className="pm-event-date">
                              Opened {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(liveEvent.createdAt))}
                            </span>
                            <span className="pm-event-name">{liveEvent.name}</span>
                            <span className="pm-event-owner">PM: {liveEvent.pmName || "Not assigned"}</span>
                          </span>
                          <span className="pm-event-toggle-meta">
                            <span>{completed} of {liveEvent.jobs.length} complete · {progress}%</span>
                            <span className="pm-event-toggle-action">
                              {isExpanded ? "Hide tasks" : "Show tasks"}
                              <span className="pm-event-toggle-icon" aria-hidden="true">+</span>
                            </span>
                          </span>
                        </button>
                        <div className="pm-event-actions">
                          <Link className="pm-open-board" href={`/events/${liveEvent.id}`}>
                            Open GIFF <span aria-hidden="true">↗</span>
                          </Link>
                          <button
                            className="pm-delete-event"
                            type="button"
                            disabled={busy}
                            onClick={() => setEventToDelete({
                              eventId: liveEvent.id,
                              name: liveEvent.name,
                              taskCount: liveEvent.jobs.length,
                            })}
                            aria-label={`Delete GIFF ${liveEvent.name}`}
                          >
                            Delete GIFF
                          </button>
                        </div>
                      </header>

                      <div className="pm-event-details" id={detailsId} hidden={!isExpanded}>
                        <div className="pm-event-progress" aria-label={`${progress}% complete`}>
                          <span style={{ width: `${progress}%` }} />
                        </div>
                        <p className="pm-event-progress-copy">{completed} of {liveEvent.jobs.length} complete · {progress}%</p>

                        {liveEvent.jobs.length === 0 ? (
                          <div className="pm-no-jobs">No tasks have been added to this GIFF yet.</div>
                        ) : (
                          <>
                            <p className="pm-reorder-note">
                              Drag tasks into the running order. It saves automatically.
                              {reorderingEventId === liveEvent.id && <span role="status"> Saving…</span>}
                            </p>
                            <ul className="pm-job-list">
                              {liveEvent.jobs.map((job) => (
                                <li
                                  key={job.id}
                                  className={`${job.done ? "is-done" : ""} ${draggedJob?.jobId === job.id ? "is-dragging" : ""} ${dragOverJobId === job.id ? "is-drag-over" : ""}`}
                                  draggable={!busy && !reorderingEventId}
                                  onDragStart={(event) => startDragging(event, liveEvent.id, job.id)}
                                  onDragOver={(event) => dragOver(event, liveEvent.id, job.id)}
                                  onDragLeave={() => setDragOverJobId((current) => current === job.id ? null : current)}
                                  onDrop={(event) => dropJob(event, liveEvent.id, job.id)}
                                  onDragEnd={() => {
                                    setDraggedJob(null);
                                    setDragOverJobId(null);
                                  }}
                                >
                                  <button
                                    className="pm-drag-handle"
                                    type="button"
                                    disabled={busy || Boolean(reorderingEventId)}
                                    onKeyDown={(event) => moveJobWithKeyboard(event, liveEvent.id, job.id, liveEvent.jobs)}
                                    aria-label={`Reorder ${job.title}. Use the up and down arrow keys, or drag.`}
                                    title="Drag to reorder"
                                  >
                                    <span aria-hidden="true">⠿</span>
                                  </button>
                                  <span className={`pm-job-priority priority-badge-${job.priority}`}>
                                    {priorityLabels[job.priority]}
                                  </span>
                                  <div className="pm-job-copy">
                                    <strong>{job.title}</strong>
                                    <span>
                                      {job.assignee ? `Assigned to ${job.assignee}` : "Unassigned"}
                                      {job.done ? ` · Completed${job.completedBy ? ` by ${job.completedBy}` : ""}` : " · Needs doing"}
                                    </span>
                                  </div>
                                  <button
                                    className="pm-delete-job"
                                    type="button"
                                    disabled={busy}
                                    onClick={() => setJobToDelete({
                                      eventId: liveEvent.id,
                                      eventName: liveEvent.name,
                                      jobId: job.id,
                                      title: job.title,
                                    })}
                                    aria-label={`Delete task ${job.title} from ${liveEvent.name}`}
                                  >
                                    Delete
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        )}
      </section>

      <footer>
        <StormBrand className="footer-storm-brand" />
        <p>Protected PM operations.</p>
      </footer>

      {jobToDelete && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setJobToDelete(null)}>
          <section className="modal pm-delete-modal" role="dialog" aria-modal="true" aria-labelledby="delete-job-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" type="button" onClick={() => setJobToDelete(null)} aria-label="Close">×</button>
            <p className="eyebrow">DELETE TASK</p>
            <h2 id="delete-job-title">Remove this task?</h2>
            <p><strong>{jobToDelete.title}</strong> will be permanently removed from {jobToDelete.eventName}.</p>
            <div className="pm-delete-actions">
              <button className="pm-cancel-delete" type="button" onClick={() => setJobToDelete(null)} disabled={busy}>Keep task</button>
              <button className="pm-confirm-delete" type="button" onClick={deleteJob} disabled={busy}>
                {busy ? "Deleting…" : "Delete task"}
              </button>
            </div>
          </section>
        </div>
      )}

      {eventToDelete && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setEventToDelete(null)}>
          <section className="modal pm-delete-modal" role="dialog" aria-modal="true" aria-labelledby="delete-event-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" type="button" onClick={() => setEventToDelete(null)} aria-label="Close">×</button>
            <p className="eyebrow">DELETE GIFF</p>
            <h2 id="delete-event-title">Delete this GIFF?</h2>
            <p>
              <strong>{eventToDelete.name}</strong> and {eventToDelete.taskCount === 0 ? "its empty task list" : eventToDelete.taskCount === 1 ? "its 1 task" : `all ${eventToDelete.taskCount} tasks`} will be permanently removed.
            </p>
            <div className="pm-delete-actions">
              <button className="pm-cancel-delete" type="button" onClick={() => setEventToDelete(null)} disabled={busy}>Keep GIFF</button>
              <button className="pm-confirm-delete" type="button" onClick={deleteGiff} disabled={busy}>
                {busy ? "Deleting…" : "Delete GIFF"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
