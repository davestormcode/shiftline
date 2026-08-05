"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

type Job = {
  id: string;
  title: string;
  details: string;
  done: boolean;
  completedBy: string | null;
  completedAt: string | null;
  createdAt: string;
};

type Event = {
  id: string;
  name: string;
  createdAt: string;
  jobs: Job[];
};

type BoardResponse = {
  events: Event[];
  selectedEventId?: string;
  error?: string;
};

async function updateBoard(payload: Record<string, string>) {
  const response = await fetch("/api/board", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = (await response.json()) as BoardResponse;
  if (!response.ok) throw new Error(data.error || "Please try again.");
  return data;
}

export default function ShiftBoard() {
  const [events, setEvents] = useState<Event[]>([]);
  const [selectedEventId, setSelectedEventId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showEventForm, setShowEventForm] = useState(false);
  const [eventName, setEventName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [jobDetails, setJobDetails] = useState("");
  const [completingJob, setCompletingJob] = useState<Job | null>(null);
  const [initials, setInitials] = useState("");
  const eventInputRef = useRef<HTMLInputElement>(null);
  const initialsInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/board")
      .then(async (response) => {
        const data = (await response.json()) as BoardResponse;
        if (!response.ok) throw new Error(data.error || "Please try again.");
        setEvents(data.events);
        setSelectedEventId(data.events[0]?.id ?? "");
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (showEventForm) eventInputRef.current?.focus();
  }, [showEventForm]);

  useEffect(() => {
    if (completingJob) initialsInputRef.current?.focus();
  }, [completingJob]);

  const selectedEvent = useMemo(
    () => events.find((event) => event.id === selectedEventId) ?? events[0],
    [events, selectedEventId]
  );
  const completed = selectedEvent?.jobs.filter((job) => job.done).length ?? 0;
  const total = selectedEvent?.jobs.length ?? 0;
  const progress = total ? Math.round((completed / total) * 100) : 0;

  function accept(data: BoardResponse, preferredId?: string) {
    setEvents(data.events);
    const nextId = data.selectedEventId || preferredId || selectedEventId || data.events[0]?.id;
    setSelectedEventId(nextId ?? "");
    setError("");
  }

  async function createEvent(event: FormEvent) {
    event.preventDefault();
    if (!eventName.trim()) return;
    setBusy(true);
    try {
      const data = await updateBoard({ action: "createEvent", name: eventName });
      accept(data);
      setEventName("");
      setShowEventForm(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function createJob(event: FormEvent) {
    event.preventDefault();
    if (!selectedEvent || !jobTitle.trim()) return;
    setBusy(true);
    try {
      const data = await updateBoard({
        action: "createJob",
        eventId: selectedEvent.id,
        title: jobTitle,
        details: jobDetails,
      });
      accept(data, selectedEvent.id);
      setJobTitle("");
      setJobDetails("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function completeJob(event: FormEvent) {
    event.preventDefault();
    if (!completingJob || !initials.trim()) return;
    setBusy(true);
    try {
      const data = await updateBoard({
        action: "completeJob",
        jobId: completingJob.id,
        initials,
      });
      accept(data, selectedEvent?.id);
      setCompletingJob(null);
      setInitials("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function reopenJob(jobId: string) {
    setBusy(true);
    try {
      const data = await updateBoard({ action: "reopenJob", jobId });
      accept(data, selectedEvent?.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Shiftline home">
          <span className="brand-mark" aria-hidden="true">S</span>
          <span>SHIFTLINE</span>
        </a>
        <button className="new-event-button" type="button" onClick={() => setShowEventForm(true)}>
          <span aria-hidden="true">＋</span> New event
        </button>
      </header>

      <section className="workspace" id="top">
        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")} aria-label="Dismiss message">×</button>
          </div>
        )}

        {loading ? (
          <div className="loading-state" role="status">
            <span className="loading-dot" /> Getting the team board ready…
          </div>
        ) : !selectedEvent ? (
          <section className="empty-state">
            <p className="eyebrow">ONE SHIFT. ONE TEAM.</p>
            <h1>Get every last job over the line.</h1>
            <p>
              Create an event, add the jobs that need doing, and let the whole team see progress at a glance.
            </p>
            <button className="primary-button large" type="button" onClick={() => setShowEventForm(true)}>
              Create your first event <span aria-hidden="true">→</span>
            </button>
          </section>
        ) : (
          <>
            <nav className="event-nav" aria-label="Events">
              <label htmlFor="event-select">Current event</label>
              <div className="select-wrap">
                <select
                  id="event-select"
                  value={selectedEvent.id}
                  onChange={(event) => setSelectedEventId(event.target.value)}
                >
                  {events.map((event) => (
                    <option key={event.id} value={event.id}>{event.name}</option>
                  ))}
                </select>
              </div>
              <span className="event-count">{events.length} {events.length === 1 ? "event" : "events"}</span>
            </nav>

            <section className="event-heading">
              <div>
                <p className="eyebrow">LIVE SHIFT BOARD</p>
                <h1>{selectedEvent.name}</h1>
              </div>
              <p className="date-stamp">
                Opened {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(selectedEvent.createdAt))}
              </p>
            </section>

            <section className={`progress-card progress-${progress}`} aria-label={`${progress}% of jobs complete`}>
              <div className="progress-copy">
                <div>
                  <p>Team progress</p>
                  <strong>{total ? `${completed} of ${total} jobs done` : "Ready for the first job"}</strong>
                </div>
                <span>{progress}%</span>
              </div>
              <div className="progress-track" aria-hidden="true">
                <div className="progress-fill" style={{ width: `${progress}%` }} />
              </div>
              <p className="progress-note">
                {progress === 100 ? "That’s the shift wrapped. Nice work, team." : progress >= 70 ? "Nearly there — keep the momentum going." : progress > 0 ? "Every tick moves the whole team forward." : "Add jobs below and get the team moving."}
              </p>
            </section>

            <div className="board-grid">
              <section className="jobs-panel">
                <div className="section-title">
                  <div>
                    <p className="eyebrow">THE RUNNING ORDER</p>
                    <h2>Jobs to finish</h2>
                  </div>
                  <span>{total - completed} remaining</span>
                </div>

                {total === 0 ? (
                  <div className="jobs-empty">
                    <span aria-hidden="true">01</span>
                    <h3>Nothing on the list yet</h3>
                    <p>Use PM tools to add the first job for the team.</p>
                  </div>
                ) : (
                  <ol className="job-list">
                    {selectedEvent.jobs.map((job, index) => (
                      <li className={`job-card ${job.done ? "is-done" : ""}`} key={job.id}>
                        <button
                          className="job-check"
                          type="button"
                          onClick={() => job.done ? reopenJob(job.id) : setCompletingJob(job)}
                          aria-label={job.done ? `Reopen ${job.title}` : `Complete ${job.title}`}
                          disabled={busy}
                        >
                          {job.done ? "✓" : String(index + 1).padStart(2, "0")}
                        </button>
                        <div className="job-body">
                          <h3>{job.title}</h3>
                          {job.details && (
                            <details>
                              <summary>Job details <span aria-hidden="true">＋</span></summary>
                              <p>{job.details}</p>
                            </details>
                          )}
                        </div>
                        <div className="job-status">
                          {job.done ? (
                            <>
                              <span className="initials-badge">{job.completedBy}</span>
                              <small>Done</small>
                            </>
                          ) : (
                            <span className="open-label">Open</span>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <aside className="pm-panel">
                <div className="pm-label"><span>PM</span> tools</div>
                <h2>Add a job</h2>
                <p>Keep it clear and actionable. The details are optional.</p>
                <form onSubmit={createJob}>
                  <label htmlFor="job-title">Job name</label>
                  <input
                    id="job-title"
                    value={jobTitle}
                    onChange={(event) => setJobTitle(event.target.value)}
                    placeholder="e.g. Clear the loading bay"
                    maxLength={140}
                    disabled={busy}
                  />
                  <label htmlFor="job-details">Details <span>optional</span></label>
                  <textarea
                    id="job-details"
                    value={jobDetails}
                    onChange={(event) => setJobDetails(event.target.value)}
                    placeholder="Add location, timing or anything the team needs to know."
                    maxLength={1200}
                    rows={5}
                    disabled={busy}
                  />
                  <button className="primary-button" type="submit" disabled={busy || !jobTitle.trim()}>
                    {busy ? "Adding…" : "Add to the list"} <span aria-hidden="true">→</span>
                  </button>
                </form>
              </aside>
            </div>
          </>
        )}
      </section>

      <footer>
        <span>SHIFTLINE</span>
        <p>Made for teams who finish well.</p>
      </footer>

      {showEventForm && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setShowEventForm(false)}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="event-modal-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" type="button" onClick={() => setShowEventForm(false)} aria-label="Close">×</button>
            <p className="eyebrow">NEW SHIFT BOARD</p>
            <h2 id="event-modal-title">Name the event</h2>
            <p>Keep it recognisable so the crew can find it quickly.</p>
            <form onSubmit={createEvent}>
              <label htmlFor="event-name">Event name</label>
              <input
                ref={eventInputRef}
                id="event-name"
                value={eventName}
                onChange={(event) => setEventName(event.target.value)}
                placeholder="e.g. Summer Sessions — Friday"
                maxLength={80}
                disabled={busy}
              />
              <button className="primary-button" type="submit" disabled={busy || !eventName.trim()}>
                {busy ? "Creating…" : "Create event"} <span aria-hidden="true">→</span>
              </button>
            </form>
          </section>
        </div>
      )}

      {completingJob && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setCompletingJob(null)}>
          <section className="modal completion-modal" role="dialog" aria-modal="true" aria-labelledby="complete-modal-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" type="button" onClick={() => setCompletingJob(null)} aria-label="Close">×</button>
            <span className="complete-icon" aria-hidden="true">✓</span>
            <p className="eyebrow">JOB COMPLETE</p>
            <h2 id="complete-modal-title">Nice one. Add your initials.</h2>
            <p className="completed-job-name">{completingJob.title}</p>
            <form onSubmit={completeJob}>
              <label htmlFor="initials">Your initials</label>
              <input
                ref={initialsInputRef}
                className="initials-input"
                id="initials"
                value={initials}
                onChange={(event) => setInitials(event.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase())}
                placeholder="DA"
                maxLength={4}
                autoComplete="off"
                disabled={busy}
              />
              <button className="primary-button" type="submit" disabled={busy || !initials.trim()}>
                {busy ? "Saving…" : "Mark as done"} <span aria-hidden="true">→</span>
              </button>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
