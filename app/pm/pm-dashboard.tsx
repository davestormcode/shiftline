"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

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
  createdAt: string;
  jobs: ManagedJob[];
};

type JobToDelete = {
  eventId: string;
  eventName: string;
  jobId: string;
  title: string;
};

type SessionResponse = {
  authenticated?: boolean;
  configured?: boolean;
  error?: string;
};

type EventsResponse = {
  events?: ManagedEvent[];
  deletedJobId?: string;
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
  const [accessCode, setAccessCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [jobToDelete, setJobToDelete] = useState<JobToDelete | null>(null);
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
      setError("");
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

  return (
    <main className="pm-admin-shell">
      <header className="topbar pm-admin-topbar">
        <Link className="brand" href="/" aria-label="STORM Shiftline home">
          <span className="storm-wordmark">STORM</span>
          <span className="brand-divider" aria-hidden="true" />
          <span className="product-name">SHIFTLINE</span>
        </Link>
        <div className="top-actions">
          {authenticated && (
            <button className="share-button" type="button" onClick={signOut} disabled={busy}>
              Sign out
            </button>
          )}
          <Link className="new-event-button topbar-link" href="/">＋ New event</Link>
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
            <p>Sign in to see every live event and safely remove jobs from the running order.</p>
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
                  {busy ? "Signing in…" : "Open live events"}<span aria-hidden="true">→</span>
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
            <section className="pm-dashboard-heading">
              <div>
                <p className="eyebrow">PM CONTROL ROOM</p>
                <h1>Live events</h1>
                <p>One protected view of every shift board and every job.</p>
              </div>
              <div className="pm-stat-grid" aria-label="Live event totals">
                <div><strong>{events.length}</strong><span>Events</span></div>
                <div><strong>{totals.jobs}</strong><span>Jobs</span></div>
                <div><strong>{totals.open}</strong><span>Open</span></div>
              </div>
            </section>

            {events.length === 0 ? (
              <section className="pm-events-empty">
                <p className="eyebrow">READY WHEN YOU ARE</p>
                <h2>No live events yet.</h2>
                <p>Create the first private event board, then it will appear here automatically.</p>
                <Link className="primary-button" href="/">Create an event <span aria-hidden="true">→</span></Link>
              </section>
            ) : (
              <section className="pm-event-list" aria-label="All live events">
                {events.map((liveEvent) => {
                  const completed = liveEvent.jobs.filter((job) => job.done).length;
                  const progress = liveEvent.jobs.length
                    ? Math.round((completed / liveEvent.jobs.length) * 100)
                    : 0;

                  return (
                    <article className="pm-event-card" key={liveEvent.id}>
                      <header>
                        <div>
                          <p className="pm-event-date">
                            Opened {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(liveEvent.createdAt))}
                          </p>
                          <h2>{liveEvent.name}</h2>
                        </div>
                        <Link className="pm-open-board" href={`/events/${liveEvent.id}`}>
                          Open board <span aria-hidden="true">↗</span>
                        </Link>
                      </header>

                      <div className="pm-event-progress" aria-label={`${progress}% complete`}>
                        <span style={{ width: `${progress}%` }} />
                      </div>
                      <p className="pm-event-progress-copy">{completed} of {liveEvent.jobs.length} complete · {progress}%</p>

                      {liveEvent.jobs.length === 0 ? (
                        <div className="pm-no-jobs">No jobs have been added to this event yet.</div>
                      ) : (
                        <ul className="pm-job-list">
                          {liveEvent.jobs.map((job) => (
                            <li key={job.id} className={job.done ? "is-done" : ""}>
                              <span className={`pm-job-priority priority-badge-${job.priority}`}>
                                {priorityLabels[job.priority]}
                              </span>
                              <div className="pm-job-copy">
                                <strong>{job.title}</strong>
                                <span>
                                  {job.assignee ? `Assigned to ${job.assignee}` : "Unassigned"}
                                  {job.done ? ` · Completed${job.completedBy ? ` by ${job.completedBy}` : ""}` : " · Open"}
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
                                aria-label={`Delete ${job.title} from ${liveEvent.name}`}
                              >
                                Delete
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </article>
                  );
                })}
              </section>
            )}
          </>
        )}
      </section>

      <footer>
        <span><b>STORM</b> / SHIFTLINE</span>
        <p>Protected PM operations.</p>
      </footer>

      {jobToDelete && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setJobToDelete(null)}>
          <section className="modal pm-delete-modal" role="dialog" aria-modal="true" aria-labelledby="delete-job-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" type="button" onClick={() => setJobToDelete(null)} aria-label="Close">×</button>
            <p className="eyebrow">DELETE JOB</p>
            <h2 id="delete-job-title">Remove this job?</h2>
            <p><strong>{jobToDelete.title}</strong> will be permanently removed from {jobToDelete.eventName}.</p>
            <div className="pm-delete-actions">
              <button className="pm-cancel-delete" type="button" onClick={() => setJobToDelete(null)} disabled={busy}>Keep job</button>
              <button className="pm-confirm-delete" type="button" onClick={deleteJob} disabled={busy}>
                {busy ? "Deleting…" : "Delete job"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
