"use client";

import Link from "next/link";
import { DragEvent, FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import AccessibleModal from "../accessible-modal";
import StormBrand from "../storm-brand";
import ThemeToggle from "../theme-toggle";
import { isoToLondonInput, londonLeaveTime } from "../../lib/london-time";

type JobPriority = "high" | "normal" | "low";
type JobStatus = "needs_doing" | "blocked" | "done";
type ActivityEntry = { id: string; jobId: string | null; action: string; actor: string; description: string; createdAt: string };
type ManagedJob = {
  id: string; title: string; details: string; priority: JobPriority; sortOrder: number;
  assignee: string | null; status: JobStatus; blockedReason: string; archived: boolean;
  archivedAt: string | null; done: boolean; completedBy: string | null; completedAt: string | null;
  updatedAt: string; createdAt: string;
};
type ManagedEvent = {
  id: string; name: string; pmName: string; departureAt: string | null; archived: boolean;
  archivedAt: string | null; updatedAt: string; createdAt: string; jobs: ManagedJob[];
  recentActivity: ActivityEntry[]; activityCount: number;
};
type SessionResponse = { authenticated?: boolean; configured?: boolean; error?: string };
type EventsResponse = {
  events?: ManagedEvent[]; createdEvent?: ManagedEvent; activity?: ActivityEntry[];
  deletedEventId?: string; announcement?: string; error?: string;
};
type EditingJob = { eventId: string; eventName: string; job: ManagedJob };

const priorityLabels: Record<JobPriority, string> = { high: "High", normal: "Standard", low: "Low" };
const statusLabels: Record<JobStatus, string> = { needs_doing: "Needs doing", blocked: "Blocked", done: "Done" };

async function readJson<T>(response: Response) {
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Please try again.");
  return data;
}

function versionOf(events: ManagedEvent[]) {
  return events.map((event) => `${event.id}:${event.updatedAt}:${event.archived}`).join("|");
}

export default function PmDashboard({ returnEvent }: { returnEvent?: string }) {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [configured, setConfigured] = useState(true);
  const [events, setEvents] = useState<ManagedEvent[]>([]);
  const [expandedEventIds, setExpandedEventIds] = useState<Set<string>>(() => new Set());
  const [accessCode, setAccessCode] = useState("");
  const [newGiffName, setNewGiffName] = useState("");
  const [newGiffPmName, setNewGiffPmName] = useState("");
  const [newDepartureAt, setNewDepartureAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [reorderingEventId, setReorderingEventId] = useState<string | null>(null);
  const [draggedJob, setDraggedJob] = useState<{ eventId: string; jobId: string } | null>(null);
  const [dragOverJobId, setDragOverJobId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [view, setView] = useState<"live" | "archived">("live");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "complete" | "needs_doing" | "blocked" | "departure">("all");
  const [creatingGiff, setCreatingGiff] = useState(false);
  const [editingEvent, setEditingEvent] = useState<ManagedEvent | null>(null);
  const [editingJob, setEditingJob] = useState<EditingJob | null>(null);
  const [eventToArchive, setEventToArchive] = useState<ManagedEvent | null>(null);
  const [eventToDelete, setEventToDelete] = useState<ManagedEvent | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [loadedActivity, setLoadedActivity] = useState<Record<string, ActivityEntry[]>>({});
  const [filterNow, setFilterNow] = useState(Date.now);
  const accessCodeRef = useRef<HTMLInputElement>(null);
  const skipRefreshRef = useRef(false);
  const versionRef = useRef("");

  useEffect(() => {
    skipRefreshRef.current = busy || Boolean(reorderingEventId) || Boolean(editingEvent) || Boolean(editingJob)
      || Boolean(eventToArchive) || Boolean(eventToDelete) || creatingGiff;
  }, [busy, creatingGiff, editingEvent, editingJob, eventToArchive, eventToDelete, reorderingEventId]);

  useEffect(() => {
    const timer = window.setInterval(() => setFilterNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  async function loadEvents(remote = false, signal?: AbortSignal) {
    const data = await readJson<EventsResponse>(await fetch("/api/pm/events", { cache: "no-store", signal }));
    const nextEvents = data.events ?? [];
    const nextVersion = versionOf(nextEvents);
    if (remote && versionRef.current && nextVersion !== versionRef.current) setAnnouncement("PM dashboard updated from another device.");
    versionRef.current = nextVersion;
    setEvents(nextEvents);
  }

  useEffect(() => {
    const controller = new AbortController();
    async function openDashboard() {
      try {
        const session = await readJson<SessionResponse>(await fetch("/api/pm/session", { cache: "no-store", signal: controller.signal }));
        if (controller.signal.aborted) return;
        setConfigured(session.configured !== false);
        setAuthenticated(Boolean(session.authenticated));
        if (session.authenticated) {
          if (returnEvent) window.location.replace(`/events/${returnEvent}/pm`);
          else await loadEvents(false, controller.signal);
        }
      } catch (reason) {
        if (reason instanceof Error && reason.name !== "AbortError") setError(reason.message);
      }
    }
    void openDashboard();
    return () => controller.abort();
  }, [returnEvent]);

  useEffect(() => {
    if (!authenticated) return;
    let pending = false;
    async function refresh() {
      if (pending || document.hidden || skipRefreshRef.current) return;
      pending = true;
      try { await loadEvents(true); setError(""); }
      catch (reason) { setError(reason instanceof Error ? `Live refresh paused: ${reason.message}` : "Live refresh paused."); }
      finally { pending = false; }
    }
    const timer = window.setInterval(() => void refresh(), 8_000);
    const onVisibility = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", onVisibility); };
  }, [authenticated]);

  useEffect(() => { if (authenticated === false) accessCodeRef.current?.focus(); }, [authenticated]);

  const visibleEvents = useMemo(() => {
    const query = search.trim().toLowerCase();
    return events.filter((event) => {
      if (event.archived !== (view === "archived")) return false;
      if (query && !event.name.toLowerCase().includes(query) && !event.pmName.toLowerCase().includes(query)) return false;
      const jobs = event.jobs.filter((job) => !job.archived);
      if (statusFilter === "complete" && !(jobs.length > 0 && jobs.every((job) => job.status === "done"))) return false;
      if (statusFilter === "needs_doing" && !jobs.some((job) => job.status === "needs_doing")) return false;
      if (statusFilter === "blocked" && !jobs.some((job) => job.status === "blocked")) return false;
      if (statusFilter === "departure") {
        if (!event.departureAt || new Date(event.departureAt).getTime() > filterNow + 2 * 60 * 60_000) return false;
      }
      return true;
    });
  }, [events, filterNow, search, statusFilter, view]);

  const totals = useMemo(() => {
    const liveEvents = events.filter((event) => !event.archived);
    const jobs = liveEvents.flatMap((event) => event.jobs.filter((job) => !job.archived));
    return { events: liveEvents.length, jobs: jobs.length, open: jobs.filter((job) => job.status !== "done").length };
  }, [events]);

  async function signIn(event: FormEvent) {
    event.preventDefault();
    if (!accessCode.trim()) return;
    setBusy(true); setError("");
    try {
      await readJson<SessionResponse>(await fetch("/api/pm/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accessCode }) }));
      if (returnEvent) {
        window.location.replace(`/events/${returnEvent}/pm`);
        return;
      }
      setAuthenticated(true); setAccessCode(""); await loadEvents(); setAnnouncement("PM access opened.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Please try again."); }
    finally { setBusy(false); }
  }

  async function signOut() {
    setBusy(true);
    try {
      await readJson<SessionResponse>(await fetch("/api/pm/session", { method: "DELETE" }));
      setAuthenticated(false); setEvents([]); setExpandedEventIds(new Set()); setError(""); setAnnouncement("Signed out.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Please try again."); }
    finally { setBusy(false); }
  }

  function toggleEventTasks(eventId: string) {
    setExpandedEventIds((current) => {
      const next = new Set(current);
      if (next.has(eventId)) next.delete(eventId);
      else next.add(eventId);
      return next;
    });
  }

  async function createGiff(event: FormEvent) {
    event.preventDefault();
    if (!newGiffName.trim() || !newGiffPmName.trim()) return;
    setBusy(true); setError("");
    try {
      const data = await readJson<EventsResponse>(await fetch("/api/pm/events", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: newGiffName, pmName: newGiffPmName, departureAt: newDepartureAt || null }),
      }));
      if (!data.createdEvent) throw new Error("The GIFF was created without a private link.");
      setEvents((current) => [data.createdEvent!, ...current]);
      setNewGiffName(""); setNewGiffPmName(""); setNewDepartureAt(""); setCreatingGiff(false); setAnnouncement(data.announcement || "GIFF created.");
      window.location.assign(`/events/${data.createdEvent.id}/pm`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Please try again."); }
    finally { setBusy(false); }
  }

  async function pmAction(payload: Record<string, unknown>, method = "PATCH") {
    setBusy(true); setError("");
    try {
      const data = await readJson<EventsResponse>(await fetch("/api/pm/events", {
        method, headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
      }));
      if (data.events) { setEvents(data.events); versionRef.current = versionOf(data.events); }
      setAnnouncement(data.announcement || "Change saved.");
      return true;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Please try again."); return false; }
    finally { setBusy(false); }
  }

  async function saveEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!editingEvent) return;
    const form = new FormData(event.currentTarget);
    const ok = await pmAction({ action: "updateEvent", eventId: editingEvent.id, name: form.get("name"), pmName: form.get("pmName"), departureAt: form.get("departureAt") || null });
    if (ok) setEditingEvent(null);
  }

  async function saveJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!editingJob) return;
    const form = new FormData(event.currentTarget);
    const ok = await pmAction({ action: "updateJob", eventId: editingJob.eventId, jobId: editingJob.job.id, title: form.get("title"), details: form.get("details"), assignee: form.get("assignee"), priority: form.get("priority"), status: form.get("status"), blockedReason: form.get("blockedReason") });
    if (ok) setEditingJob(null);
  }

  async function loadOlderActivity(eventId: string) {
    setBusy(true);
    try {
      const data = await readJson<EventsResponse>(await fetch(`/api/pm/events?activityEventId=${encodeURIComponent(eventId)}&limit=100`, { cache: "no-store" }));
      setLoadedActivity((current) => ({ ...current, [eventId]: data.activity ?? [] }));
      setAnnouncement("Older activity loaded.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Please try again."); }
    finally { setBusy(false); }
  }

  async function reorderJob(eventId: string, sourceJobId: string, targetJobId: string) {
    if (sourceJobId === targetJobId || reorderingEventId) return;
    const managedEvent = events.find((candidate) => candidate.id === eventId);
    if (!managedEvent) return;
    const activeJobs = managedEvent.jobs.filter((job) => !job.archived);
    const archivedJobs = managedEvent.jobs.filter((job) => job.archived);
    const sourceIndex = activeJobs.findIndex((job) => job.id === sourceJobId);
    const targetIndex = activeJobs.findIndex((job) => job.id === targetJobId);
    if (sourceIndex < 0 || targetIndex < 0) return;
    const previousJobs = managedEvent.jobs;
    const nextActive = [...activeJobs];
    const [moved] = nextActive.splice(sourceIndex, 1); nextActive.splice(targetIndex, 0, moved);
    setEvents((current) => current.map((candidate) => candidate.id === eventId ? { ...candidate, jobs: [...nextActive, ...archivedJobs] } : candidate));
    setReorderingEventId(eventId); setError("");
    try {
      const data = await readJson<EventsResponse>(await fetch("/api/pm/events", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "reorderJobs", eventId, jobIds: nextActive.map((job) => job.id) }) }));
      setAnnouncement(data.announcement || "Task running order saved.");
    } catch (reason) {
      setEvents((current) => current.map((candidate) => candidate.id === eventId ? { ...candidate, jobs: previousJobs } : candidate));
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally { setReorderingEventId(null); }
  }

  function moveJobWithKeyboard(event: KeyboardEvent<HTMLButtonElement>, eventId: string, jobId: string, jobs: ManagedJob[]) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const currentIndex = jobs.findIndex((job) => job.id === jobId);
    const target = jobs[currentIndex + (event.key === "ArrowUp" ? -1 : 1)];
    if (target) void reorderJob(eventId, jobId, target.id);
  }

  function moveJobBy(eventId: string, jobId: string, jobs: ManagedJob[], offset: -1 | 1) {
    const currentIndex = jobs.findIndex((job) => job.id === jobId);
    const target = jobs[currentIndex + offset];
    if (target) void reorderJob(eventId, jobId, target.id);
  }

  function clearFilters() {
    setSearch("");
    setStatusFilter("all");
    setAnnouncement("Search and filters cleared.");
  }

  function startDragging(event: DragEvent<HTMLLIElement>, eventId: string, jobId: string) {
    if (busy || reorderingEventId) { event.preventDefault(); return; }
    event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", jobId);
    event.dataTransfer.setData("application/x-shiftline-event", eventId); setDraggedJob({ eventId, jobId });
  }
  function dragOver(event: DragEvent<HTMLLIElement>, eventId: string, jobId: string) {
    const sourceEventId = draggedJob?.eventId || event.dataTransfer.getData("application/x-shiftline-event");
    const sourceJobId = draggedJob?.jobId || event.dataTransfer.getData("text/plain");
    if (sourceEventId !== eventId || !sourceJobId || sourceJobId === jobId) return;
    event.preventDefault(); event.dataTransfer.dropEffect = "move"; setDragOverJobId(jobId);
  }
  function dropJob(event: DragEvent<HTMLLIElement>, eventId: string, targetJobId: string) {
    event.preventDefault();
    const sourceEventId = draggedJob?.eventId || event.dataTransfer.getData("application/x-shiftline-event");
    const sourceJobId = draggedJob?.jobId || event.dataTransfer.getData("text/plain");
    if (sourceEventId === eventId && sourceJobId) void reorderJob(eventId, sourceJobId, targetJobId);
    setDraggedJob(null); setDragOverJobId(null);
  }

  return (
    <main className="pm-admin-shell">
      <a className="skip-link" href="#pm-main-content">Skip to content</a>
      <header className="topbar pm-admin-topbar">
        <Link className="brand" href="/" aria-label="STORM GIFF home"><StormBrand /></Link>
        <p className="topbar-title">PM control room</p>
        <div className="top-actions">
          <ThemeToggle />
          {authenticated && <button className="share-button pm-sign-out" type="button" onClick={signOut} disabled={busy} aria-label="Sign out of PM control"><span aria-hidden="true">↪</span><span>Sign out</span></button>}
        </div>
      </header>

      <section className="pm-admin-main" id="pm-main-content" tabIndex={-1}>
        {announcement && <div className="action-status" role="status" aria-live="polite" aria-atomic="true"><span aria-hidden="true">✓</span><p>{announcement}</p><button type="button" onClick={() => setAnnouncement("")} aria-label="Dismiss confirmation">×</button></div>}
        {error && <div className="error-banner" role="alert"><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss message">×</button></div>}
        {authenticated === null ? (
          <div className="pm-admin-loading" role="status"><span className="loading-dot" /> Checking PM access…</div>
        ) : !authenticated ? (
          <section className="pm-login-card">
            <div className="pm-login-mark" aria-hidden="true">PM</div><p className="eyebrow">STORM OPERATIONS</p><h1>PM control room</h1>
            <p>{returnEvent ? "Sign in to open this event’s PM controls." : "Sign in to manage every live and archived GIFF."}</p>
            {configured ? <form onSubmit={signIn}><label htmlFor="pm-access-code">PM access code</label><input ref={accessCodeRef} id="pm-access-code" type="password" value={accessCode} onChange={(event) => setAccessCode(event.target.value)} autoComplete="current-password" disabled={busy} /><button className="primary-button" type="submit" disabled={busy || !accessCode.trim()}>{busy ? "Signing in…" : "Open GIFF control"}<span aria-hidden="true">→</span></button></form> : <div className="pm-config-note" role="alert">PM access is not configured.</div>}
          </section>
        ) : (
          <>
            <section className="pm-dashboard-heading">
              <div><p className="eyebrow">PM CONTROL ROOM</p><h1>{view === "live" ? "Live GIFFs" : "Archived GIFFs"}</h1><p>Search, filter and manage site operations.</p></div>
              <div className="pm-dashboard-summary"><button className="pm-new-giff-button" type="button" onClick={() => setCreatingGiff(true)}><span aria-hidden="true">＋</span> New GIFF</button><div className="pm-stat-grid" role="group" aria-label="Live GIFF totals"><div><strong>{totals.events}</strong><span>Live GIFFs</span></div><div><strong>{totals.jobs}</strong><span>Tasks</span></div><div><strong>{totals.open}</strong><span>Unfinished</span></div></div></div>
            </section>

            <section className="pm-controls" aria-label="GIFF search and filters">
              <div className="pm-view-tabs" role="group" aria-label="GIFF view"><button type="button" className={view === "live" ? "is-active" : ""} onClick={() => setView("live")}>Live</button><button type="button" className={view === "archived" ? "is-active" : ""} onClick={() => setView("archived")}>Archived</button></div>
              <label><span>Search GIFF or PM</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search" /></label>
              <label><span>Filter</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}><option value="all">All</option><option value="complete">Complete</option><option value="needs_doing">Needs doing</option><option value="blocked">Blocked</option><option value="departure">Departure approaching / overdue</option></select></label>
            </section>

            <div className="pm-results-meta" role="status"><p>Showing <strong>{visibleEvents.length}</strong> of {events.filter((event) => event.archived === (view === "archived")).length} {view} GIFFs</p>{(search || statusFilter !== "all") && <button type="button" onClick={clearFilters}>Clear filters</button>}</div>

            {visibleEvents.length === 0 ? <section className="pm-events-empty"><p className="eyebrow">NO MATCHES</p><h2>No {view} GIFFs found.</h2><p>Change the search or filters above.</p></section> : (
              <section className="pm-event-list" aria-label={`${view === "live" ? "Live" : "Archived"} GIFFs`}>
                {visibleEvents.map((managedEvent) => {
                  const jobs = managedEvent.jobs.filter((job) => !job.archived);
                  const archivedJobs = managedEvent.jobs.filter((job) => job.archived);
                  const completed = jobs.filter((job) => job.status === "done").length;
                  const blocked = jobs.filter((job) => job.status === "blocked").length;
                  const progress = jobs.length ? Math.round((completed / jobs.length) * 100) : 0;
                  const expanded = expandedEventIds.has(managedEvent.id);
                  const activity = loadedActivity[managedEvent.id] ?? managedEvent.recentActivity;
                  return (
                    <article id={`event-${managedEvent.id}`} className={`pm-event-card ${expanded ? "is-expanded" : ""} ${managedEvent.archived ? "is-archived" : ""}`} key={managedEvent.id}>
                      <header>
                        <button className="pm-event-toggle" type="button" aria-expanded={expanded} aria-controls={`pm-event-details-${managedEvent.id}`} onClick={() => toggleEventTasks(managedEvent.id)}>
                          <span className="pm-event-toggle-copy"><span className="pm-event-date">{managedEvent.archived ? "Archived" : `Opened ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(managedEvent.createdAt))}`}</span><span className="pm-event-name">{managedEvent.name}</span><span className="pm-event-owner">PM: {managedEvent.pmName || "Not assigned"}{managedEvent.departureAt ? ` · Leave at ${londonLeaveTime(managedEvent.departureAt)}` : ""}</span></span>
                          <span className="pm-event-toggle-meta"><span>{completed} of {jobs.length} complete · {blocked} blocked</span><span className="pm-event-toggle-action">{expanded ? "Hide controls" : "Show controls"}<span className="pm-event-toggle-icon" aria-hidden="true">+</span></span></span>
                        </button>
                        <div className="pm-event-actions">
                          <Link className="pm-open-board" prefetch={false} href={`/events/${managedEvent.id}${managedEvent.archived ? "" : "/pm"}`}>{managedEvent.archived ? "View archived board" : "Open event PM control"} <span aria-hidden="true">↗</span></Link>
                          {!managedEvent.archived && <button className="pm-edit-button" type="button" onClick={() => setEditingEvent(managedEvent)}>Edit</button>}
                          {managedEvent.archived ? <><button className="pm-restore-button" type="button" onClick={() => void pmAction({ action: "restoreEvent", eventId: managedEvent.id })}>Restore</button><button className="pm-delete-event" type="button" onClick={() => { setEventToDelete(managedEvent); setDeleteConfirmation(""); }}>Delete permanently</button></> : <button className="pm-archive-button" type="button" onClick={() => setEventToArchive(managedEvent)}>Archive GIFF</button>}
                        </div>
                      </header>
                      <div className="pm-event-details" id={`pm-event-details-${managedEvent.id}`} hidden={!expanded}>
                        <div className="pm-event-progress" role="progressbar" aria-label="GIFF completion" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{ width: `${progress}%` }} /></div><p className="pm-event-progress-copy">{completed} of {jobs.length} complete · {progress}% · {blocked} blocked</p>
                        {jobs.length === 0 ? <div className="pm-no-jobs">No active tasks in this GIFF.</div> : <><p className="pm-reorder-note">Drag tasks into the running order, use the arrow keys, or use Move up / Move down on touch screens.{reorderingEventId === managedEvent.id && <span role="status"> Saving…</span>}</p><ul className="pm-job-list">{jobs.map((job, jobIndex) => (
                          <li key={job.id} className={`${job.status === "done" ? "is-done" : ""} ${job.status === "blocked" ? "is-blocked" : ""} ${draggedJob?.jobId === job.id ? "is-dragging" : ""} ${dragOverJobId === job.id ? "is-drag-over" : ""}`} draggable={!managedEvent.archived && !busy && !reorderingEventId} onDragStart={(event) => startDragging(event, managedEvent.id, job.id)} onDragOver={(event) => dragOver(event, managedEvent.id, job.id)} onDragLeave={() => setDragOverJobId((current) => current === job.id ? null : current)} onDrop={(event) => dropJob(event, managedEvent.id, job.id)} onDragEnd={() => { setDraggedJob(null); setDragOverJobId(null); }}>
                            <button className="pm-drag-handle" type="button" disabled={managedEvent.archived || busy || Boolean(reorderingEventId)} onKeyDown={(event) => moveJobWithKeyboard(event, managedEvent.id, job.id, jobs)} aria-label={`Reorder ${job.title}. Use up and down arrow keys, or drag.`}><span aria-hidden="true">⠿</span></button>
                            <span className={`pm-job-priority priority-badge-${job.priority}`}>{priorityLabels[job.priority]}</span>
                            <div className="pm-job-copy"><strong>{job.title}</strong><span>{job.assignee ? `Assigned to ${job.assignee}` : "Unassigned"} · {statusLabels[job.status]}{job.blockedReason ? ` — ${job.blockedReason}` : ""}</span></div>
                            {!managedEvent.archived && <div className="pm-mobile-reorder" aria-label={`Move ${job.title} in the running order`}><button type="button" onClick={() => moveJobBy(managedEvent.id, job.id, jobs, -1)} disabled={busy || Boolean(reorderingEventId) || jobIndex === 0} aria-label={`Move ${job.title} up`}>↑ <span>Move up</span></button><button type="button" onClick={() => moveJobBy(managedEvent.id, job.id, jobs, 1)} disabled={busy || Boolean(reorderingEventId) || jobIndex === jobs.length - 1} aria-label={`Move ${job.title} down`}>↓ <span>Move down</span></button></div>}
                            {!managedEvent.archived && <div className="pm-job-actions"><button type="button" onClick={() => setEditingJob({ eventId: managedEvent.id, eventName: managedEvent.name, job })}>Edit</button><button type="button" onClick={() => void pmAction({ action: "archiveJob", eventId: managedEvent.id, jobId: job.id })}>Archive</button></div>}
                          </li>
                        ))}</ul></>}
                        {archivedJobs.length > 0 && <details className="pm-archived-tasks"><summary>Archived tasks ({archivedJobs.length})</summary><ul>{archivedJobs.map((job) => <li key={job.id}><span><strong>{job.title}</strong><small>{statusLabels[job.status]}</small></span><div><button type="button" onClick={() => void pmAction({ action: "restoreJob", eventId: managedEvent.id, jobId: job.id })}>Restore</button><button type="button" onClick={() => void pmAction({ eventId: managedEvent.id, jobId: job.id }, "DELETE")}>Delete permanently</button></div></li>)}</ul></details>}
                        <section className="pm-activity" aria-labelledby={`activity-${managedEvent.id}`}><h3 id={`activity-${managedEvent.id}`}>Recent activity</h3>{activity.length ? <ol>{activity.map((entry) => <li key={entry.id}><time dateTime={entry.createdAt}>{new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(entry.createdAt))}</time><span>{entry.description}</span></li>)}</ol> : <p>No recorded activity yet.</p>}{managedEvent.activityCount > managedEvent.recentActivity.length && !loadedActivity[managedEvent.id] && <button type="button" onClick={() => void loadOlderActivity(managedEvent.id)} disabled={busy}>Load older activity</button>}</section>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        )}
      </section>
      <footer><StormBrand className="footer-storm-brand" /><p>Protected PM operations.</p></footer>

      {creatingGiff && <AccessibleModal labelledBy="create-giff-title" className="pm-create-modal" onClose={() => setCreatingGiff(false)}><button className="modal-close" type="button" onClick={() => setCreatingGiff(false)} aria-label="Close new GIFF form">×</button><p className="eyebrow">NEW PRIVATE GIFF</p><h2 id="create-giff-title">Create a GIFF</h2><p id="create-giff-description">Start a private running order. You can add and reorder tasks after creation.</p><form onSubmit={createGiff} aria-describedby="create-giff-description"><div className="pm-create-fields"><div><label htmlFor="new-giff-name">GIFF name</label><input id="new-giff-name" value={newGiffName} onChange={(event) => setNewGiffName(event.target.value)} maxLength={80} placeholder="e.g. Summer Sessions — Friday" required disabled={busy} /></div><div><label htmlFor="new-giff-pm-name">PM name</label><input id="new-giff-pm-name" value={newGiffPmName} onChange={(event) => setNewGiffPmName(event.target.value)} maxLength={80} placeholder="Responsible PM" autoComplete="name" required disabled={busy} /></div><div><label htmlFor="new-giff-departure">Leave site at <span>optional</span></label><input id="new-giff-departure" type="datetime-local" value={newDepartureAt} onChange={(event) => setNewDepartureAt(event.target.value)} disabled={busy} /></div></div><div className="modal-form-actions"><button className="confirmation-secondary" type="button" onClick={() => setCreatingGiff(false)}>Cancel</button><button className="confirmation-primary" type="submit" disabled={busy || !newGiffName.trim() || !newGiffPmName.trim()}>{busy ? "Creating…" : "Create GIFF"}</button></div></form></AccessibleModal>}

      {editingEvent && <AccessibleModal labelledBy="edit-giff-title" className="pm-edit-modal" onClose={() => setEditingEvent(null)}><button className="modal-close" type="button" onClick={() => setEditingEvent(null)} aria-label="Close">×</button><p className="eyebrow">GIFF SETTINGS</p><h2 id="edit-giff-title">Edit GIFF</h2><form onSubmit={saveEvent}><label htmlFor="edit-giff-name">GIFF name</label><input id="edit-giff-name" name="name" defaultValue={editingEvent.name} maxLength={80} required /><label htmlFor="edit-giff-pm">Responsible PM</label><input id="edit-giff-pm" name="pmName" defaultValue={editingEvent.pmName} maxLength={80} required /><label htmlFor="edit-giff-departure">Leave site at <span>optional</span></label><input id="edit-giff-departure" name="departureAt" type="datetime-local" defaultValue={isoToLondonInput(editingEvent.departureAt)} /><p className="field-note">Times are shown in Europe/London and follow daylight-saving changes.</p><div className="modal-form-actions"><button className="confirmation-secondary" type="button" onClick={() => setEditingEvent(null)}>Cancel</button><button className="confirmation-primary" type="submit" disabled={busy}>Save settings</button></div></form></AccessibleModal>}

      {editingJob && <AccessibleModal labelledBy="edit-task-title" className="pm-edit-modal" onClose={() => setEditingJob(null)}><button className="modal-close" type="button" onClick={() => setEditingJob(null)} aria-label="Close">×</button><p className="eyebrow">EDIT TASK</p><h2 id="edit-task-title">Edit task</h2><p>{editingJob.eventName}</p><form onSubmit={saveJob}><label htmlFor="edit-task-name">Task title</label><input id="edit-task-name" name="title" defaultValue={editingJob.job.title} maxLength={140} required /><label htmlFor="edit-task-details">Details</label><textarea id="edit-task-details" name="details" defaultValue={editingJob.job.details} maxLength={1200} rows={4} /><label htmlFor="edit-task-assignee">Assignee</label><input id="edit-task-assignee" name="assignee" defaultValue={editingJob.job.assignee ?? ""} maxLength={80} /><div className="form-row"><div><label htmlFor="edit-task-priority">Priority</label><select id="edit-task-priority" name="priority" defaultValue={editingJob.job.priority}><option value="high">High</option><option value="normal">Standard</option><option value="low">Low</option></select></div><div><label htmlFor="edit-task-status">State</label><select id="edit-task-status" name={editingJob.job.status === "done" ? undefined : "status"} defaultValue={editingJob.job.status} disabled={editingJob.job.status === "done"}><option value="needs_doing">Needs doing</option><option value="blocked">Blocked</option>{editingJob.job.status === "done" && <option value="done">Done</option>}</select>{editingJob.job.status === "done" && <input type="hidden" name="status" value="done" />}</div></div><label htmlFor="edit-task-blocked-reason">Blocked reason <span>optional</span></label><input id="edit-task-blocked-reason" name="blockedReason" defaultValue={editingJob.job.blockedReason} maxLength={240} disabled={editingJob.job.status === "done"} /><div className="modal-form-actions"><button className="confirmation-secondary" type="button" onClick={() => setEditingJob(null)}>Cancel</button><button className="confirmation-primary" type="submit" disabled={busy}>Save task</button></div></form></AccessibleModal>}

      {eventToArchive && <AccessibleModal labelledBy="archive-giff-title" className="pm-delete-modal" onClose={() => setEventToArchive(null)}><button className="modal-close" type="button" onClick={() => setEventToArchive(null)} aria-label="Close">×</button><p className="eyebrow">ARCHIVE GIFF</p><h2 id="archive-giff-title">Archive this GIFF?</h2><p><strong>{eventToArchive.name}</strong> will become read-only, but can be restored.</p><div className="pm-delete-actions"><button className="pm-cancel-delete" type="button" onClick={() => setEventToArchive(null)}>Cancel</button><button className="confirmation-primary" type="button" disabled={busy} onClick={async () => { if (await pmAction({ action: "archiveEvent", eventId: eventToArchive.id })) { setEventToArchive(null); setView("archived"); } }}>Archive GIFF</button></div></AccessibleModal>}

      {eventToDelete && <AccessibleModal labelledBy="delete-giff-title" className="pm-delete-modal" onClose={() => setEventToDelete(null)}><button className="modal-close" type="button" onClick={() => setEventToDelete(null)} aria-label="Close">×</button><p className="eyebrow">PERMANENT DELETE</p><h2 id="delete-giff-title">Delete archived GIFF?</h2><p>This cannot be undone. Enter <strong>{eventToDelete.name}</strong> to confirm.</p><label htmlFor="delete-confirmation">GIFF name</label><input id="delete-confirmation" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} autoComplete="off" /><div className="pm-delete-actions"><button className="pm-cancel-delete" type="button" onClick={() => setEventToDelete(null)}>Cancel</button><button className="pm-confirm-delete" type="button" disabled={busy || deleteConfirmation !== eventToDelete.name} onClick={async () => { if (await pmAction({ eventId: eventToDelete.id, confirmation: deleteConfirmation }, "DELETE")) setEventToDelete(null); }}>Delete permanently</button></div></AccessibleModal>}
    </main>
  );
}
