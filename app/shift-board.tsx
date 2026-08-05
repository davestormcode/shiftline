"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type JobPriority = "high" | "normal" | "low";

type Job = {
  id: string;
  title: string;
  details: string;
  priority: JobPriority;
  assignee: string | null;
  done: boolean;
  completedBy: string | null;
  completedAt: string | null;
  createdAt: string;
};

type ShiftEvent = {
  id: string;
  name: string;
  createdAt: string;
  jobs: Job[];
};

type BoardResponse = {
  event?: ShiftEvent;
  error?: string;
};

type ShiftBoardProps = {
  eventId?: string;
};

const priorityLabels: Record<JobPriority, string> = {
  high: "High priority",
  normal: "Standard",
  low: "Low priority",
};

const completionNotes = [
  { delay: 0, frequency: 523.25, volume: 0.46 },
  { delay: 0.08, frequency: 659.25, volume: 0.4 },
  { delay: 0.16, frequency: 783.99, volume: 0.36 },
  { delay: 0.27, frequency: 1046.5, volume: 0.3 },
] as const;

function playCompletionPing(context: AudioContext) {
  const now = context.currentTime;
  const master = context.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.exponentialRampToValueAtTime(0.24, now + 0.018);
  master.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
  master.connect(context.destination);

  for (const note of completionNotes) {
    const start = now + note.delay;
    const oscillator = context.createOscillator();
    const noteGain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(note.frequency, start);
    noteGain.gain.setValueAtTime(0.0001, start);
    noteGain.gain.exponentialRampToValueAtTime(note.volume, start + 0.012);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.58);
    oscillator.connect(noteGain).connect(master);
    oscillator.start(start);
    oscillator.stop(start + 0.6);
  }
}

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

export default function ShiftBoard({ eventId }: ShiftBoardProps) {
  const router = useRouter();
  const [boardEvent, setBoardEvent] = useState<ShiftEvent | null>(null);
  const [loading, setLoading] = useState(Boolean(eventId));
  const [missingEvent, setMissingEvent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showEventForm, setShowEventForm] = useState(false);
  const [eventName, setEventName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [jobDetails, setJobDetails] = useState("");
  const [jobPriority, setJobPriority] = useState<JobPriority>("normal");
  const [jobAssignee, setJobAssignee] = useState("");
  const [completingJob, setCompletingJob] = useState<Job | null>(null);
  const [jobToReopen, setJobToReopen] = useState<Job | null>(null);
  const [initials, setInitials] = useState("");
  const [copied, setCopied] = useState(false);
  const eventInputRef = useRef<HTMLInputElement>(null);
  const initialsInputRef = useRef<HTMLInputElement>(null);
  const completionAudioRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (!eventId) return;

    const controller = new AbortController();

    fetch(`/api/board?eventId=${encodeURIComponent(eventId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = (await response.json()) as BoardResponse;
        if (!response.ok) {
          setMissingEvent(response.status === 404);
          throw new Error(data.error || "Please try again.");
        }
        setBoardEvent(data.event ?? null);
        setError("");
      })
      .catch((reason: Error) => {
        if (reason.name !== "AbortError") setError(reason.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [eventId]);

  useEffect(() => {
    if (showEventForm) eventInputRef.current?.focus();
  }, [showEventForm]);

  useEffect(() => {
    if (completingJob) initialsInputRef.current?.focus();
  }, [completingJob]);

  useEffect(() => () => {
    const context = completionAudioRef.current;
    completionAudioRef.current = null;
    if (context && context.state !== "closed") void context.close();
  }, []);

  const completed = boardEvent?.jobs.filter((job) => job.done).length ?? 0;
  const total = boardEvent?.jobs.length ?? 0;
  const progress = total ? Math.round((completed / total) * 100) : 0;

  function accept(data: BoardResponse) {
    if (data.event) setBoardEvent(data.event);
    setError("");
  }

  async function prepareCompletionPing() {
    try {
      completionAudioRef.current ??= new AudioContext();
      if (completionAudioRef.current.state === "suspended") {
        await completionAudioRef.current.resume();
      }
      return completionAudioRef.current;
    } catch {
      return null;
    }
  }

  async function createEvent(event: FormEvent) {
    event.preventDefault();
    if (!eventName.trim()) return;
    setBusy(true);
    try {
      const data = await updateBoard({ action: "createEvent", name: eventName });
      if (!data.event) throw new Error("The event was created without a board link.");
      setEventName("");
      setShowEventForm(false);
      router.push(`/events/${data.event.id}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function createJob(event: FormEvent) {
    event.preventDefault();
    if (!boardEvent || !jobTitle.trim()) return;
    setBusy(true);
    try {
      const data = await updateBoard({
        action: "createJob",
        eventId: boardEvent.id,
        title: jobTitle,
        details: jobDetails,
        priority: jobPriority,
        assignee: jobAssignee,
      });
      accept(data);
      setJobTitle("");
      setJobDetails("");
      setJobPriority("normal");
      setJobAssignee("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function completeJob(event: FormEvent) {
    event.preventDefault();
    if (!boardEvent || !completingJob || !initials.trim()) return;
    const audioContext = await prepareCompletionPing();
    setBusy(true);
    try {
      const data = await updateBoard({
        action: "completeJob",
        eventId: boardEvent.id,
        jobId: completingJob.id,
        initials,
      });
      accept(data);
      if (audioContext) playCompletionPing(audioContext);
      setCompletingJob(null);
      setInitials("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function reopenJob() {
    if (!boardEvent || !jobToReopen) return;
    setBusy(true);
    try {
      const data = await updateBoard({
        action: "reopenJob",
        eventId: boardEvent.id,
        jobId: jobToReopen.id,
      });
      accept(data);
      setJobToReopen(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copyEventLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setError("Copy didn’t work. Select the address in your browser instead.");
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="STORM Shiftline home">
          <span className="storm-wordmark">STORM</span>
          <span className="brand-divider" aria-hidden="true" />
          <span className="product-name">SHIFTLINE</span>
        </Link>
        <div className="top-actions">
          {boardEvent && (
            <a
              className="aat-hotspot"
              href="#add-task"
              aria-label="Jump to add a task"
              title="Add a task"
            >
              AAT
            </a>
          )}
          <Link className="pm-dashboard-link" href="/pm">
            PM dashboard
          </Link>
          {boardEvent && (
            <button className="share-button" type="button" onClick={copyEventLink}>
              {copied ? "Link copied" : "Share board"}
            </button>
          )}
          <button className="new-event-button" type="button" onClick={() => setShowEventForm(true)}>
            <span aria-hidden="true">＋</span> New event
          </button>
        </div>
      </header>

      <section className="workspace" id="top">
        {error && !missingEvent && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")} aria-label="Dismiss message">×</button>
          </div>
        )}

        {loading ? (
          <div className="loading-state" role="status">
            <span className="loading-dot" /> Opening the private event board…
          </div>
        ) : missingEvent ? (
          <section className="empty-state missing-state">
            <p className="eyebrow">PRIVATE EVENT BOARD</p>
            <h1>This link is not available.</h1>
            <p>
              Check that you have the complete event link, or ask the project manager to share it again.
            </p>
            <button className="primary-button large" type="button" onClick={() => setShowEventForm(true)}>
              Create a new event <span aria-hidden="true">→</span>
            </button>
          </section>
        ) : !boardEvent ? (
          <section className="empty-state home-state">
            <p className="eyebrow">STORM EVENT OPERATIONS</p>
            <h1>Every job. One live line.</h1>
            <p>
              Give each event its own private board, rank what matters, assign clear owners and let the whole crew see momentum live.
            </p>
            <button className="primary-button large" type="button" onClick={() => setShowEventForm(true)}>
              Start a shift board <span aria-hidden="true">→</span>
            </button>
            <div className="feature-ribbon" aria-label="Shiftline features">
              <span>Private event links</span>
              <span>Priority-first jobs</span>
              <span>Clear ownership</span>
            </div>
          </section>
        ) : (
          <>
            <section className="event-heading">
              <div>
                <p className="eyebrow">LIVE STORM SHIFT BOARD</p>
                <h1 title={boardEvent.name}>{boardEvent.name}</h1>
              </div>
              <p className="date-stamp">
                Opened {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(boardEvent.createdAt))}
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
                    <p className="eyebrow">LIVE RUNNING ORDER</p>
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
                    {boardEvent.jobs.map((job, index) => (
                      <li className={`job-card priority-${job.priority} ${job.done ? "is-done" : ""}`} key={job.id}>
                        <button
                          className="job-card-action"
                          type="button"
                          onClick={() => job.done ? setJobToReopen(job) : setCompletingJob(job)}
                          aria-label={job.done ? `Review completion for ${job.title}` : `Complete ${job.title}`}
                          disabled={busy}
                        >
                          <span className="job-check" aria-hidden="true">
                            {job.done ? "✓" : String(index + 1).padStart(2, "0")}
                          </span>
                          <div className="job-body">
                            <div className="job-meta">
                              <span className={`priority-badge priority-badge-${job.priority}`}>
                                {priorityLabels[job.priority]}
                              </span>
                              {job.assignee && <span className="assignee-label">Assigned to {job.assignee}</span>}
                            </div>
                            <h3>{job.title}</h3>
                          </div>
                          <div className="job-status">
                            {job.done ? (
                              <>
                                <span className="initials-badge">{job.completedBy}</span>
                                <small>Done</small>
                              </>
                            ) : (
                              <span className="open-label">Needs doing</span>
                            )}
                          </div>
                        </button>
                        {job.details && (
                          <details className="job-details">
                            <summary>Job details <span aria-hidden="true">＋</span></summary>
                            <p>{job.details}</p>
                          </details>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </section>

              <aside className="pm-panel" id="add-task">
                <div className="pm-label"><span>PM</span> tools</div>
                <h2>Add a job</h2>
                <p>Set the owner and priority so the crew knows what comes first.</p>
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
                  <div className="form-row">
                    <div>
                      <label htmlFor="job-assignee">Assigned to <span>optional</span></label>
                      <input
                        id="job-assignee"
                        value={jobAssignee}
                        onChange={(event) => setJobAssignee(event.target.value)}
                        placeholder="Name or team"
                        maxLength={80}
                        disabled={busy}
                      />
                    </div>
                    <div>
                      <label htmlFor="job-priority">Priority</label>
                      <select
                        id="job-priority"
                        value={jobPriority}
                        onChange={(event) => setJobPriority(event.target.value as JobPriority)}
                        disabled={busy}
                      >
                        <option value="high">High</option>
                        <option value="normal">Standard</option>
                        <option value="low">Low</option>
                      </select>
                    </div>
                  </div>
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
                    {busy ? "Adding…" : "Add to the line"} <span aria-hidden="true">→</span>
                  </button>
                </form>
              </aside>
            </div>

            <section className="event-access-bar event-access-footer" aria-label="Private event link">
              <div>
                <span className="access-icon" aria-hidden="true">↗</span>
                <p><strong>Private event link</strong><span>Only people with this exact link can open this board.</span></p>
              </div>
              <button type="button" onClick={copyEventLink}>{copied ? "Copied" : "Copy link"}</button>
            </section>
          </>
        )}
      </section>

      <footer>
        <span><b>STORM</b> / SHIFTLINE</span>
        <p>Made for teams who finish well.</p>
      </footer>

      {showEventForm && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setShowEventForm(false)}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="event-modal-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" type="button" onClick={() => setShowEventForm(false)} aria-label="Close">×</button>
            <p className="eyebrow">NEW PRIVATE SHIFT BOARD</p>
            <h2 id="event-modal-title">Name the event</h2>
            <p>We’ll create a unique link to share only with this event team.</p>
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
                {busy ? "Creating…" : "Create private link"} <span aria-hidden="true">→</span>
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

      {jobToReopen && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setJobToReopen(null)}>
          <section className="modal reopen-modal" role="dialog" aria-modal="true" aria-labelledby="reopen-modal-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" type="button" onClick={() => setJobToReopen(null)} aria-label="Close">×</button>
            <p className="eyebrow">COMPLETED JOB</p>
            <h2 id="reopen-modal-title">Undo this completion?</h2>
            <p><strong>{jobToReopen.title}</strong> will move back into the jobs that need doing.</p>
            <div className="confirmation-actions">
              <button className="confirmation-secondary" type="button" onClick={() => setJobToReopen(null)} disabled={busy}>Keep as done</button>
              <button className="confirmation-primary" type="button" onClick={reopenJob} disabled={busy}>
                {busy ? "Reopening…" : "Undo completion"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
