"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { departureCountdown } from "../lib/countdown";
import { londonLeaveTime } from "../lib/london-time";
import StormBrand from "./storm-brand";

type JobPriority = "high" | "normal" | "low";
type JobStatus = "needs_doing" | "blocked" | "done";

type DisplayJob = {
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
  createdAt: string;
};

type DisplayEvent = {
  id: string;
  name: string;
  pmName: string;
  departureAt: string | null;
  archived: boolean;
  createdAt: string;
  jobs: DisplayJob[];
};

type DisplayResponse = {
  event?: DisplayEvent;
  error?: string;
};

type DigitalDisplayProps = {
  eventId: string;
  crewUrl: string;
};

const priorityLabels: Record<JobPriority, string> = {
  high: "High priority",
  normal: "Standard",
  low: "Low priority",
};

const tasksPerPage = 10;

function DisplayBrand() {
  return (
    <div className="display-brand"><StormBrand /></div>
  );
}

export default function DigitalDisplay({ eventId, crewUrl }: DigitalDisplayProps) {
  const [displayEvent, setDisplayEvent] = useState<DisplayEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState<Date | null>(null);
  const [taskPage, setTaskPage] = useState(0);
  const activeTaskCount = displayEvent?.jobs.filter((job) => job.status !== "done").length ?? 0;
  const taskPageCount = Math.max(1, Math.ceil(activeTaskCount / tasksPerPage));

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;

    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const response = await fetch(`/api/board?eventId=${encodeURIComponent(eventId)}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = (await response.json()) as DisplayResponse;
        if (!response.ok) {
          setMissing(response.status === 404);
          throw new Error(data.error || "Please try again.");
        }
        setDisplayEvent(data.event ?? null);
        setMissing(false);
        setError("");
      } catch (reason) {
        if (reason instanceof Error && reason.name !== "AbortError") {
          setError(reason.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setNow(new Date());
        }
        pending = false;
      }
    }

    void refresh();
    const refreshTimer = window.setInterval(() => void refresh(), 10_000);
    const clockTimer = window.setInterval(() => setNow(new Date()), 60_000);
    const onVisibility = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      controller.abort();
      window.clearInterval(refreshTimer);
      window.clearInterval(clockTimer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [eventId]);

  useEffect(() => {
    if (taskPageCount === 1) return;

    const rotationTimer = window.setInterval(() => {
      setTaskPage((currentPage) => (currentPage + 1) % taskPageCount);
    }, 8_000);

    return () => window.clearInterval(rotationTimer);
  }, [taskPageCount]);

  if (loading) {
    return (
      <main className="digital-display-page">
        <div className="digital-display-frame display-state-frame">
          <DisplayBrand />
          <div className="display-state" role="status">
            <span className="display-loading-mark" aria-hidden="true" />
            <p>Opening the live GIFF display…</p>
          </div>
        </div>
      </main>
    );
  }

  if (missing || !displayEvent) {
    return (
      <main className="digital-display-page">
        <div className="digital-display-frame display-state-frame">
          <DisplayBrand />
          <div className="display-state">
            <p className="display-eyebrow">DISPLAY LINK UNAVAILABLE</p>
            <h1>This GIFF cannot be opened.</h1>
            <p>Ask the project manager to copy the digital display link again.</p>
          </div>
        </div>
      </main>
    );
  }

  const completedJobs = displayEvent.jobs.filter((job) => job.status === "done");
  const activeJobs = displayEvent.jobs.filter((job) => job.status !== "done");
  const completed = completedJobs.length;
  const total = displayEvent.jobs.length;
  const progress = total ? Math.round((completed / total) * 100) : 0;
  const effectiveTaskPage = taskPage % taskPageCount;
  const firstVisibleTask = effectiveTaskPage * tasksPerPage;
  const visibleTasks = activeJobs.slice(firstVisibleTask, firstVisibleTask + tasksPerPage);
  const lastVisibleTask = firstVisibleTask + visibleTasks.length;
  const countdown = displayEvent.departureAt && now ? departureCountdown(displayEvent.departureAt, now) : null;

  return (
    <main className="digital-display-page">
      <div className={`digital-display-frame ${progress === 100 ? "display-is-complete" : ""}`}>
        <header className="digital-display-header">
          <DisplayBrand />
          <div className="digital-display-header-meta">
            {countdown && (
              <section className={`display-countdown is-${countdown.state}`} aria-label={`${countdown.label}${countdown.value ? ` ${countdown.value}` : ""}. Leave at ${londonLeaveTime(displayEvent.departureAt!)}`}>
                <span>{countdown.label}</span>
                {countdown.value && <strong>{countdown.value}</strong>}
                <small>Leave at {londonLeaveTime(displayEvent.departureAt!)}</small>
              </section>
            )}
            <div className="display-clock" role="group" aria-label="Current time">
              <strong>{now ? now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "--:--"}</strong>
              <span>{now ? now.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) : "Live display"}</span>
            </div>
          </div>
        </header>

        <div className="digital-display-summary">
          <div>
            <section className="digital-display-title">
              <p className="display-eyebrow">{displayEvent.archived ? "ARCHIVED · READ ONLY" : "LIVE STORM GIFF"}</p>
              <h1>{displayEvent.name}</h1>
              <p>PM: {displayEvent.pmName || "Not assigned"}</p>
            </section>

            <section className="digital-display-progress" aria-label={`${progress}% of tasks complete`}>
              <div>
                <p>Team progress</p>
                <strong>{total ? `${completed} of ${total} tasks done` : "Ready for the first task"}</strong>
              </div>
              <span>{progress}%</span>
              <div className="display-progress-track" aria-hidden="true">
                <i style={{ width: `${progress}%` }} />
              </div>
            </section>
          </div>

          <aside className="display-crew-qr" aria-label="Crew link QR code">
            <QRCodeSVG
              className="display-crew-qr-code"
              level="M"
              marginSize={4}
              size={192}
              title={`Open the crew link for ${displayEvent.name}`}
              value={crewUrl}
            />
            <strong>Scan to update</strong>
            <span>Crew link</span>
          </aside>
        </div>

        <section className="digital-running-order">
          <header>
            <div>
              <p className="display-eyebrow">LIVE RUNNING ORDER</p>
              <h2>{progress === 100 ? "GIFF complete" : "Tasks to finish"}</h2>
            </div>
            <strong>{activeJobs.length}<span> remaining</span></strong>
          </header>

          {activeJobs.length === 0 ? (
            <div className="display-all-done">
              <span aria-hidden="true">✓</span>
              <div>
                <h3>{total ? "That’s the GIFF wrapped." : "Ready for the first task."}</h3>
                <p>{total ? "Nice work, team." : "New tasks will appear here automatically."}</p>
              </div>
            </div>
          ) : (
            <>
              <div className="display-task-pagination" aria-live="polite">
                <span>
                  Showing {firstVisibleTask + 1}–{lastVisibleTask} of {activeJobs.length} tasks
                </span>
                {taskPageCount > 1 && (
                  <div aria-label={`Task page ${effectiveTaskPage + 1} of ${taskPageCount}`}>
                    {Array.from({ length: taskPageCount }, (_, pageIndex) => (
                      <i className={pageIndex === effectiveTaskPage ? "is-current" : ""} key={pageIndex} />
                    ))}
                  </div>
                )}
              </div>
              <ol className="display-task-list" key={effectiveTaskPage}>
                {visibleTasks.map((job, index) => (
                  <li className={`display-task display-priority-${job.priority} ${job.status === "blocked" ? "is-blocked" : ""}`} key={job.id}>
                    <span className="display-task-number">{String(firstVisibleTask + index + 1).padStart(2, "0")}</span>
                    <div className="display-task-copy">
                      <div>
                        <span className={`display-priority display-priority-${job.priority}`}>
                          {priorityLabels[job.priority]}
                        </span>
                        {job.assignee && <span className="display-assignee">{job.assignee}</span>}
                      </div>
                      <h3>{job.title}</h3>
                      {(job.status === "blocked" ? job.blockedReason : job.details) && <p>{job.status === "blocked" ? job.blockedReason : job.details}</p>}
                    </div>
                    <span className={job.status === "blocked" ? "display-blocked" : "display-needs-doing"}>{job.status === "blocked" ? "Blocked" : "Needs doing"}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>

        <div className="digital-display-footer">
          <StormBrand className="footer-storm-brand" />
          <p>{error ? `Connection issue · ${error}` : "Live output · updates every 10 seconds"}</p>
        </div>
      </div>
    </main>
  );
}
