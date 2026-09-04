"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import AccessibleModal from "./accessible-modal";
import StormBrand from "./storm-brand";
import ThemeToggle from "./theme-toggle";
import { departureCountdown } from "../lib/countdown";
import { londonLeaveTime } from "../lib/london-time";
import { refreshFreshness } from "../lib/refresh-freshness";

type JobPriority = "high" | "normal" | "low";
type JobStatus = "needs_doing" | "blocked" | "done";

type Job = {
  id: string;
  title: string;
  details: string;
  priority: JobPriority;
  assignee: string | null;
  status: JobStatus;
  blockedReason: string;
  done: boolean;
  completedBy: string | null;
  completedAt: string | null;
  updatedAt: string;
  createdAt: string;
};

type ShiftEvent = {
  id: string;
  name: string;
  pmName: string;
  departureAt: string | null;
  archived: boolean;
  archivedAt: string | null;
  updatedAt: string;
  createdAt: string;
  jobs: Job[];
};

type BoardResponse = {
  event?: ShiftEvent;
  error?: string;
  announcement?: string;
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
  const [boardEvent, setBoardEvent] = useState<ShiftEvent | null>(null);
  const [loading, setLoading] = useState(Boolean(eventId));
  const [missingEvent, setMissingEvent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [jobDetails, setJobDetails] = useState("");
  const [jobPriority, setJobPriority] = useState<JobPriority>("normal");
  const [jobAssignee, setJobAssignee] = useState("");
  const [completingJob, setCompletingJob] = useState<Job | null>(null);
  const [jobToReopen, setJobToReopen] = useState<Job | null>(null);
  const [jobToBlock, setJobToBlock] = useState<Job | null>(null);
  const [blockedReason, setBlockedReason] = useState("");
  const [initials, setInitials] = useState("");
  const [copiedLink, setCopiedLink] = useState<"crew" | "display" | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [recentlyCompleted, setRecentlyCompleted] = useState<Job | null>(null);
  const [lastSuccessfulRefresh, setLastSuccessfulRefresh] = useState<number | null>(null);
  const [refreshPaused, setRefreshPaused] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [now, setNow] = useState(Date.now);
  const initialsInputRef = useRef<HTMLInputElement>(null);
  const completionAudioRef = useRef<AudioContext | null>(null);
  const skipRefreshRef = useRef(false);
  const currentVersionRef = useRef("");

  useEffect(() => {
    skipRefreshRef.current = busy || Boolean(completingJob) || Boolean(jobToReopen) || Boolean(jobToBlock)
      || Boolean(jobTitle || jobDetails || jobAssignee);
  }, [busy, completingJob, jobAssignee, jobDetails, jobTitle, jobToBlock, jobToReopen]);

  useEffect(() => {
    if (!eventId) return;
    const boardId = eventId;

    const controller = new AbortController();
    let pending = false;

    async function refresh(initial = false) {
      if (pending || (!initial && (document.hidden || skipRefreshRef.current))) return;
      pending = true;
      try {
        const response = await fetch(`/api/board?eventId=${encodeURIComponent(boardId)}`, { cache: "no-store", signal: controller.signal });
        const data = (await response.json()) as BoardResponse;
        if (!response.ok) {
          setMissingEvent(response.status === 404);
          throw new Error(data.error || "Please try again.");
        }
        const nextEvent = data.event ?? null;
        const nextVersion = nextEvent ? `${nextEvent.updatedAt}:${nextEvent.jobs.map((job) => `${job.id}:${job.updatedAt}`).join("|")}` : "";
        if (!initial && currentVersionRef.current && nextVersion !== currentVersionRef.current) {
          setAnnouncement("Live GIFF updated from another device.");
        }
        currentVersionRef.current = nextVersion;
        setBoardEvent(nextEvent);
        setMissingEvent(false);
        setLastSuccessfulRefresh(Date.now());
        setRefreshPaused(false);
        setError("");
      } catch (reason) {
        if (reason instanceof Error && reason.name !== "AbortError") {
          setRefreshPaused(true);
          setError(`Live refresh paused: ${reason.message}`);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
        pending = false;
      }
    }

    void refresh(true);
    const timer = window.setInterval(() => void refresh(), 7_500);
    const onVisibility = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [eventId, refreshNonce]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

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
  const unfinishedJobs = boardEvent?.jobs.filter((job) => job.status !== "done") ?? [];
  const completedJobs = boardEvent?.jobs.filter((job) => job.status === "done") ?? [];
  const countdown = boardEvent?.departureAt ? departureCountdown(boardEvent.departureAt, new Date(now)) : null;
  const freshness = refreshFreshness(lastSuccessfulRefresh, now);

  function accept(data: BoardResponse) {
    if (data.event) {
      setBoardEvent(data.event);
      currentVersionRef.current = `${data.event.updatedAt}:${data.event.jobs.map((job) => `${job.id}:${job.updatedAt}`).join("|")}`;
    }
    if (data.announcement) setAnnouncement(data.announcement);
    setLastSuccessfulRefresh(now);
    setRefreshPaused(false);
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
      setRecentlyCompleted(completingJob);
      setAnnouncement("");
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
      if (recentlyCompleted?.id === jobToReopen.id) setRecentlyCompleted(null);
      setJobToReopen(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function undoRecentCompletion() {
    if (!boardEvent || !recentlyCompleted) return;
    setBusy(true);
    try {
      accept(await updateBoard({ action: "reopenJob", eventId: boardEvent.id, jobId: recentlyCompleted.id }));
      setRecentlyCompleted(null);
      setAnnouncement(`${recentlyCompleted.title} returned to Tasks to finish.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function blockJob(event: FormEvent) {
    event.preventDefault();
    if (!boardEvent || !jobToBlock) return;
    setBusy(true);
    try {
      accept(await updateBoard({ action: "blockJob", eventId: boardEvent.id, jobId: jobToBlock.id, blockedReason }));
      setJobToBlock(null);
      setBlockedReason("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally { setBusy(false); }
  }

  async function unblockJob(job: Job) {
    if (!boardEvent) return;
    setBusy(true);
    try { accept(await updateBoard({ action: "unblockJob", eventId: boardEvent.id, jobId: job.id })); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Please try again."); }
    finally { setBusy(false); }
  }

  async function copyEventLink(kind: "crew" | "display" = "crew") {
    if (!boardEvent) return;
    try {
      const suffix = kind === "display" ? "/display" : "";
      const url = `${window.location.origin}/events/${boardEvent.id}${suffix}`;
      await navigator.clipboard.writeText(url);
      setCopiedLink(kind);
      setAnnouncement(`${kind === "crew" ? "Crew" : "Digital display"} link copied.`);
      window.setTimeout(() => setCopiedLink(null), 2200);
    } catch {
      setError("Copy didn’t work. Select the address in your browser instead.");
    }
  }

  async function shareCrewLink() {
    if (!boardEvent) return;
    const url = `${window.location.origin}/events/${boardEvent.id}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `STORM GIFF — ${boardEvent.name}`, text: "Open the crew task board", url });
        setAnnouncement("Crew link shared.");
        return;
      } catch (reason) {
        if (reason instanceof Error && reason.name === "AbortError") return;
      }
    }
    await copyEventLink("crew");
  }

  return (
    <main className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="topbar">
        <Link className="brand" href="/" aria-label="STORM GIFF home">
          <StormBrand />
        </Link>
        <p className="topbar-title">Site operations, finished properly.</p>
        <div className="top-actions">
          <ThemeToggle />
          {boardEvent && (
            <a
              className="aat-hotspot"
              href="#add-task"
              title="Add a task"
            >
              <span aria-hidden="true">＋</span> Add task
            </a>
          )}
          <Link className="pm-dashboard-link" href="/pm">
            PM dashboard
          </Link>
          {boardEvent && (
            <button className="share-button crew-share-button" type="button" onClick={shareCrewLink} aria-label={copiedLink === "crew" ? "Crew link copied" : "Share crew link"}>
              <span aria-hidden="true">↗</span><span>{copiedLink === "crew" ? "Copied" : "Share"}</span>
            </button>
          )}
        </div>
      </header>

      <section className="workspace" id="main-content" tabIndex={-1}>
        {announcement && (
          <div className="action-status" role="status" aria-live="polite" aria-atomic="true">
            <span aria-hidden="true">✓</span><p>{announcement}</p>
            <button type="button" onClick={() => setAnnouncement("")} aria-label="Dismiss confirmation">×</button>
          </div>
        )}
        {error && !missingEvent && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            {refreshPaused ? (
              <button type="button" onClick={() => { setError(""); setRefreshNonce((value) => value + 1); }}>Retry live refresh</button>
            ) : (
              <button type="button" onClick={() => setError("")} aria-label="Dismiss message">×</button>
            )}
          </div>
        )}

        {loading ? (
          <div className="loading-state" role="status">
            <span className="loading-dot" /> Opening the private GIFF…
          </div>
        ) : missingEvent ? (
          <section className="empty-state missing-state">
            <p className="eyebrow">PRIVATE GIFF</p>
            <h1>This link is not available.</h1>
            <p>
              Check that you have the complete GIFF link, or ask the project manager to share it again.
            </p>
            <Link className="primary-button large" href="/">
              Back to STORM GIFF <span aria-hidden="true">→</span>
            </Link>
          </section>
        ) : !boardEvent ? (
          <section className="empty-state home-state">
            <p className="eyebrow">STORM EVENT OPERATIONS</p>
            <h1>Site tasks. Clear owners. Nothing forgotten.</h1>
            <p>
              Give each GIFF its own private task board, rank what matters, assign clear owners and let the whole crew see momentum live.
            </p>
            <Link className="primary-button large" href="/pm">
              Open PM control room <span aria-hidden="true">→</span>
            </Link>
            <div className="feature-ribbon" aria-label="STORM GIFF features">
              <span>Private GIFF links</span>
              <span>Priority-first tasks</span>
              <span>Clear ownership</span>
            </div>
          </section>
        ) : (
          <>
            <section className="event-heading">
              <div>
                <p className="eyebrow">{boardEvent.archived ? "ARCHIVED STORM GIFF" : "LIVE STORM GIFF"}</p>
                <h1 title={boardEvent.name}>{boardEvent.name}</h1>
              </div>
              <div className="event-heading-meta">
                <p className="date-stamp">
                  Opened {new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(boardEvent.createdAt))}
                </p>
                <p className="giff-pm-owner">PM: {boardEvent.pmName || "Not assigned"}</p>
              </div>
            </section>

            <section className={`crew-status-strip is-${refreshPaused ? "paused" : countdown?.state ?? freshness.state}`} aria-label="GIFF timing and refresh status">
              <div className="crew-status-item">
                <span>London leave time</span>
                <strong>{boardEvent.departureAt ? londonLeaveTime(boardEvent.departureAt) : "Not set"}</strong>
              </div>
              <div className="crew-status-item crew-status-countdown">
                <span>{countdown?.label ?? "Departure timing"}</span>
                <strong>{countdown?.value || (countdown?.state === "zero" ? "Leave now" : "No countdown")}</strong>
              </div>
              <div className="crew-status-item crew-status-freshness">
                <span>{refreshPaused ? "Offline · live refresh paused" : freshness.state === "stale" ? "Refresh may be stale" : "Live refresh active"}</span>
                <strong>{freshness.label}</strong>
              </div>
              {refreshPaused && <button type="button" onClick={() => { setError(""); setRefreshNonce((value) => value + 1); }}>Retry now</button>}
            </section>

            {boardEvent.archived && (
              <div className="archive-banner" role="status">
                <strong>Archived GIFF</strong>
                <span>This private link is read-only. Ask the PM to restore it before making changes.</span>
              </div>
            )}

            {recentlyCompleted && (
              <div className="completion-success" role="status" aria-live="polite" aria-atomic="true">
                <span aria-hidden="true">✓</span>
                <p><strong>Task marked done.</strong> {recentlyCompleted.title}</p>
                <button type="button" onClick={undoRecentCompletion} disabled={busy}>Undo</button>
              </div>
            )}

            <section className={`progress-card progress-${progress}`} aria-label={`${progress}% of tasks complete`}>
              <div className="progress-copy">
                <div>
                  <p>Team progress</p>
                  <strong>{total ? `${completed} of ${total} tasks done` : "Ready for the first task"}</strong>
                </div>
                <span>{progress}%</span>
              </div>
              <div className="progress-track" aria-hidden="true">
                <div className="progress-fill" style={{ width: `${progress}%` }} />
              </div>
              <p className="progress-note">
                {progress === 100 ? "That’s the GIFF wrapped. Nice work, team." : progress >= 70 ? "Nearly there — keep the momentum going." : progress > 0 ? "Every tick moves the whole team forward." : "Add tasks below and get the team moving."}
              </p>
            </section>

            <div className="board-grid">
              <section className="jobs-panel">
                <div className="section-title">
                  <div>
                    <p className="eyebrow">LIVE RUNNING ORDER</p>
                    <h2>Tasks to finish</h2>
                  </div>
                  <span>{total - completed} remaining</span>
                </div>

                {unfinishedJobs.length === 0 ? (
                  <div className="jobs-empty">
                    <span aria-hidden="true">✓</span>
                    <h3>{total ? "All tasks are done" : "Nothing on the list yet"}</h3>
                    <p>{total ? "Completion history is available in Done below." : "Use Board tools to add the first task for the team."}</p>
                  </div>
                ) : (
                  <ol className="job-list">
                    {unfinishedJobs.map((job) => (
                      <li className={`job-card priority-${job.priority} ${job.status === "blocked" ? "is-blocked" : ""}`} key={job.id}>
                        <button
                          className="job-card-action"
                          type="button"
                          onClick={() => setCompletingJob(job)}
                          aria-label={`Mark ${job.title} done${job.status === "blocked" ? ", currently blocked" : ""}`}
                          disabled={busy || boardEvent.archived}
                        >
                          <span className="job-check" aria-hidden="true">
                            ✓
                          </span>
                          <div className="job-body">
                            <div className="job-meta">
                              <span className={`priority-badge priority-badge-${job.priority}`}>
                                {priorityLabels[job.priority]}
                              </span>
                              {job.assignee && <span className="assignee-label">Assigned to {job.assignee}</span>}
                            </div>
                            <h3>{job.title}</h3>
                            {job.details && <p className="job-details-preview"><strong>{job.priority === "high" ? "Important: " : ""}</strong>{job.details}</p>}
                          </div>
                          <div className="job-status">
                            <span className="mark-done-control"><span aria-hidden="true">✓</span> Mark done</span>
                            {job.status === "blocked" ? <span className="blocked-label">Blocked</span> : <span className="open-label">Needs doing</span>}
                          </div>
                        </button>
                        {job.details && (
                          <details className="job-details">
                            <summary>Task details <span aria-hidden="true">＋</span></summary>
                            <p>{job.details}</p>
                          </details>
                        )}
                        {job.status === "blocked" && job.blockedReason && <p className="blocked-reason"><strong>Blocked:</strong> {job.blockedReason}</p>}
                        {!job.done && !boardEvent.archived && (
                          <div className="job-state-actions">
                            {job.status === "blocked" ? (
                              <button type="button" onClick={() => void unblockJob(job)} disabled={busy}>Return to Needs doing</button>
                            ) : (
                              <button type="button" onClick={() => { setJobToBlock(job); setBlockedReason(""); }} disabled={busy}>Mark blocked</button>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ol>
                )}

                {completedJobs.length > 0 && (
                  <details className="done-section">
                    <summary>Done <span>({completedJobs.length})</span></summary>
                    <ol className="job-list done-job-list">
                      {completedJobs.map((job) => (
                        <li className="job-card is-done" key={job.id}>
                          <button className="job-card-action" type="button" onClick={() => setJobToReopen(job)} aria-label={`Review completion for ${job.title}`} disabled={busy || boardEvent.archived}>
                            <span className="job-check" aria-hidden="true">✓</span>
                            <div className="job-body"><h3>{job.title}</h3><p className="completion-history">Completed by {job.completedBy || "crew"}{job.completedAt ? ` · ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(job.completedAt))}` : ""}</p></div>
                            <div className="job-status"><span className="initials-badge">{job.completedBy}</span><small>Done</small></div>
                          </button>
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </section>

              <aside className="pm-panel" id="add-task">
                <div className="pm-label"><span>BOARD</span> tools</div>
                <h2>Add a task</h2>
                <p>{boardEvent.archived ? "This archived GIFF is read-only." : "Set the owner and priority so the crew knows what comes first."}</p>
                <form onSubmit={createJob}>
                  <label htmlFor="job-title">Task</label>
                  <input
                    id="job-title"
                    value={jobTitle}
                    onChange={(event) => setJobTitle(event.target.value)}
                    placeholder="e.g. Clear the loading bay"
                    maxLength={140}
                    disabled={busy || boardEvent.archived}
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
                        disabled={busy || boardEvent.archived}
                      />
                    </div>
                    <div>
                      <label htmlFor="job-priority">Priority</label>
                      <select
                        id="job-priority"
                        value={jobPriority}
                        onChange={(event) => setJobPriority(event.target.value as JobPriority)}
                        disabled={busy || boardEvent.archived}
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
                    disabled={busy || boardEvent.archived}
                  />
                  <button className="primary-button" type="submit" disabled={busy || boardEvent.archived || !jobTitle.trim()}>
                    {busy ? "Adding…" : "Add to the line"} <span aria-hidden="true">→</span>
                  </button>
                </form>
              </aside>
            </div>

            <div className="event-access-stack event-access-footer" role="group" aria-label="GIFF links">
              <section className="event-access-bar" aria-label="Crew link">
                <div>
                  <span className="access-icon" aria-hidden="true">↗</span>
                  <p><strong>Crew link</strong><span>Share this private task board with the crew.</span></p>
                </div>
                <button type="button" onClick={() => copyEventLink("crew")}>
                  {copiedLink === "crew" ? "Copied" : "Copy link"}
                </button>
              </section>
              <section className="event-access-bar display-access-bar" aria-label="Digital display link">
                <div>
                  <span className="access-icon display-access-icon" aria-hidden="true">▯</span>
                  <p><strong>Digital display link</strong><span>Portrait live view designed for a 1080 × 1920 screen.</span></p>
                </div>
                <button type="button" onClick={() => copyEventLink("display")}>
                  {copiedLink === "display" ? "Copied" : "Copy link"}
                </button>
              </section>
            </div>
          </>
        )}
      </section>

      <footer>
        <StormBrand className="footer-storm-brand" />
        <p>Site tasks. Clear owners. Nothing forgotten.</p>
      </footer>

      {completingJob && (
        <AccessibleModal labelledBy="complete-modal-title" className="completion-modal" onClose={() => setCompletingJob(null)}>
            <button className="modal-close" type="button" onClick={() => setCompletingJob(null)} aria-label="Close">×</button>
            <span className="complete-icon" aria-hidden="true">✓</span>
            <p className="eyebrow">TASK COMPLETE</p>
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
        </AccessibleModal>
      )}

      {jobToReopen && (
        <AccessibleModal labelledBy="reopen-modal-title" className="reopen-modal" onClose={() => setJobToReopen(null)}>
            <button className="modal-close" type="button" onClick={() => setJobToReopen(null)} aria-label="Close">×</button>
            <p className="eyebrow">COMPLETED TASK</p>
            <h2 id="reopen-modal-title">Undo this completion?</h2>
            <p><strong>{jobToReopen.title}</strong> will move back into the tasks that need doing.</p>
            <div className="confirmation-actions">
              <button className="confirmation-secondary" type="button" onClick={() => setJobToReopen(null)} disabled={busy}>Keep as done</button>
              <button className="confirmation-primary" type="button" onClick={reopenJob} disabled={busy}>
                {busy ? "Reopening…" : "Undo completion"}
              </button>
            </div>
        </AccessibleModal>
      )}

      {jobToBlock && (
        <AccessibleModal labelledBy="block-modal-title" className="block-modal" onClose={() => setJobToBlock(null)}>
          <button className="modal-close" type="button" onClick={() => setJobToBlock(null)} aria-label="Close">×</button>
          <p className="eyebrow">BLOCK TASK</p>
          <h2 id="block-modal-title">What is stopping this task?</h2>
          <p><strong>{jobToBlock.title}</strong> will stay visible as unfinished work.</p>
          <form onSubmit={blockJob}>
            <label htmlFor="blocked-reason">Blocked reason <span>optional</span></label>
            <input id="blocked-reason" value={blockedReason} onChange={(event) => setBlockedReason(event.target.value)} maxLength={240} placeholder="e.g. Waiting for power" />
            <button className="confirmation-primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Mark blocked"}</button>
          </form>
        </AccessibleModal>
      )}
    </main>
  );
}
