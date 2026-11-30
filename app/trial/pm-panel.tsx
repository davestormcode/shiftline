"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import StormBrand from "../storm-brand";
import ReadyByEditor from "./ready-by-editor";
import { progress, type TrialAction, type TrialBoard, type TrialTask } from "./model";
import { registerDraftForm, acceptJobEntry } from "@/lib/planner-drafts";
import { ANYONE, departmentKey, departmentOptions } from "@/lib/departments";
import "./pm-panel.css";

type PmProps = {
  board: TrialBoard;
  send: (action: TrialAction) => Promise<TrialBoard>;
  busy: boolean;
  links: Record<"crew" | "landscape" | "portrait", string>;
  dashboardHref?: string;
  eventInfo?: ReactNode;
  readyBy: string | null;
  archived?: boolean;
  trackDrafts?: boolean;
};
type Save = (action: TrialAction) => Promise<TrialBoard | null>;

function DepartmentField({ value = ANYONE, departments }: { value?: string; departments: string[] }) {
  const id = useId();
  const [name, setName] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = departments.filter(item => departmentKey(item).includes(departmentKey(name)));
  const selected = Math.min(active, Math.max(0, matches.length - 1));
  function choose(item: string) { setName(item); setOpen(false); setActive(0); }
  return <div className="tpm-department-field">
    <label htmlFor={id}>Department</label>
    <input id={id} name="department" role="combobox" aria-autocomplete="list" aria-expanded={open}
      aria-controls={open ? `${id}-options` : undefined} aria-activedescendant={open && matches.length ? `${id}-option-${selected}` : undefined}
      maxLength={50} value={name} autoComplete="off" placeholder={ANYONE} aria-describedby={`${id}-hint`}
      onChange={event => { setName(event.target.value); setOpen(true); setActive(0); }}
      onFocus={event => { event.currentTarget.select(); setOpen(true); }} onBlur={() => setOpen(false)}
      onKeyDown={event => {
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setOpen(false); }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault(); setOpen(true);
          setActive(index => !open ? 0 : Math.max(0, Math.min(matches.length - 1, index + (event.key === "ArrowDown" ? 1 : -1))));
        }
        if (event.key === "Enter" && open) {
          event.preventDefault();
          if (matches[selected]) choose(matches[selected]); else setOpen(false);
        }
      }} />
    {open && <div id={`${id}-options`} className="tpm-department-options" role="listbox" aria-label="Saved departments">
      {matches.map((item, index) => <button key={item} id={`${id}-option-${index}`} type="button" role="option"
        aria-selected={selected === index} tabIndex={-1} onMouseDown={event => event.preventDefault()} onClick={() => choose(item)}>{item}</button>)}
      {!matches.length && <p>“{name.trim()}” will be added when you save the job.</p>}
    </div>}
    <p id={`${id}-hint`}>Choose a department or type a new one. Saved departments are available on every GIFF. Anyone is always available.</p>
  </div>;
}

function DescriptionField({ value = "", count = 1 }: { value?: string; count?: number }) {
  return <label>Description <span className="tpm-hint">{count > 1 ? `Optional · for all ${count} jobs` : "Optional"}</span>
    <textarea name="details" rows={2} maxLength={1200} defaultValue={value} />
  </label>;
}

function EstimateFields({ task }: { task?: TrialTask }) {
  const savedHours = task?.hours ?? 1;
  const wholeHours = Math.floor(savedHours);
  const savedMinutes = (savedHours - wholeHours) * 60;
  const legacyEstimate = !Number.isInteger(savedHours * 4);
  const [minutes, setMinutes] = useState(legacyEstimate ? "saved" : String(savedMinutes));
  return (
    <div className="tpm-estimates tpm-estimate-fields">
      <label>Hours per person<input type="number" name="hours" min={minutes === "0" ? 1 : 0} max={minutes === "0" ? 48 : 47} step="1" required defaultValue={wholeHours}
        onChange={() => { if (minutes === "saved") setMinutes("0"); }} /></label>
      <label>Minutes<select name="minutes" value={minutes} onChange={event => setMinutes(event.target.value)}>
        {minutes === "saved" && <option value="saved">{savedMinutes.toLocaleString("en-GB", { maximumFractionDigits: 2 })} (saved)</option>}
        {[0, 15, 30, 45].map(value => <option key={value} value={value}>{String(value).padStart(2, "0")}</option>)}
      </select></label>
      <label>People<input type="number" name="people" min="1" max="100" step="1" required defaultValue={task?.people ?? 1} /></label>
    </div>
  );
}

function estimatedHours(values: FormData, task?: TrialTask) {
  // Preserve a saved estimate from an older editor unless the PM changes it.
  if (values.get("minutes") === "saved" && task) return task.hours;
  return Number(values.get("hours")) + Number(values.get("minutes")) / 60;
}

function JobEditor({ task, days, departments, busy, send, onClose, trackDrafts }: {
  task: TrialTask;
  days: TrialBoard["days"];
  departments: string[];
  busy: boolean;
  send: Save;
  onClose: () => void;
  trackDrafts: boolean;
}) {
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const title = String(values.get("title")).trim();
    const details = String(values.get("details"));
    if (!title) return;
    if (await send({
      type: "edit", id: task.id, title, day: String(values.get("day")),
      department: String(values.get("department")),
      ...(details !== (task.details ?? "").replace(/\r\n?/g, "\n") && { details }),
      location: String(values.get("location")).trim(), hours: estimatedHours(values, task),
      people: Number(values.get("people")), waiting: values.has("waiting"),
    })) onClose();
  }

  return (
    <form ref={trackDrafts ? registerDraftForm : undefined} className="tpm-editor" onSubmit={save} aria-label={`Edit ${task.title}`}>
      <fieldset disabled={busy}>
        <label>Job name<input autoFocus name="title" maxLength={140} required defaultValue={task.title} /></label>
        <DescriptionField value={task.details} />
        <DepartmentField value={task.department} departments={departments} />
        <div className="tpm-estimates">
          <label>Day<select aria-label="Day" name="day" defaultValue={task.day}>{days.map(day => <option key={day.id} value={day.id}>{day.label}</option>)}</select></label>
          <label>Location<input name="location" maxLength={80} defaultValue={task.location} /></label>
        </div>
        <EstimateFields task={task} />
        <label className="tpm-check"><input name="waiting" type="checkbox" defaultChecked={task.waiting} /> Hold this job</label>
        <div className="tpm-form-actions">
          <button className="tpm-primary" type="submit">Save changes</button>
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="tpm-remove" type="button" onClick={async () => {
            if (window.confirm(`Remove “${task.title}” from this event?`) && await send({ type: "remove", id: task.id })) onClose();
          }}>Remove job</button>
        </div>
      </fieldset>
    </form>
  );
}

function AddJobs({ day, label, departments, send, busy, trackDrafts }: { day: string; label: string; departments: string[]; send: Save; busy: boolean; trackDrafts: boolean }) {
  const [receipt, setReceipt] = useState("");
  const [titles, setTitles] = useState("");
  const lines = titles.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const details = form.elements.namedItem("details") as HTMLTextAreaElement;
    if (!lines.length) return;
    if (await send({
      type: "add", day, titles: lines, details: details.value, location: String(values.get("location")).trim(),
      department: String(values.get("department")),
      hours: estimatedHours(values), people: Number(values.get("people")),
    })) {
      setReceipt(`${lines.length === 1 ? "1 job" : `${lines.length} jobs`} added to ${label}.`);
      details.value = "";
      if (trackDrafts) acceptJobEntry(form);
      setTitles("");
      form.querySelector("textarea")?.focus();
    }
  }
  return (
    <section className="tpm-card" id="tpm-add-jobs">
      <h2>Add jobs</h2>
      <form ref={trackDrafts ? registerDraftForm : undefined} onSubmit={add}>
        <fieldset disabled={busy}>
          <label>Job names <span className="tpm-hint">One per line</span>
            <textarea name="titles" rows={3} required value={titles} onChange={e => { setTitles(e.target.value); setReceipt(""); }} placeholder={"Build stage\nLay carpet"} />
          </label>
          <DescriptionField count={lines.length} />
          <DepartmentField departments={departments} />
          <label>Location <span className="tpm-hint">Optional</span><input name="location" maxLength={80} placeholder="e.g. Main room" /></label>
          <EstimateFields />
          <button className="tpm-primary tpm-wide" type="submit" disabled={!lines.length}>Add {lines.length > 1 ? `${lines.length} jobs` : "job"} to {label}</button>
          {receipt && <p className="tpm-receipt" role="status">{receipt}</p>}
        </fieldset>
      </form>
    </section>
  );
}

const destinations = [
  { key: "crew", label: "Crew mobile", detail: "Crew pack and QR code" },
  { key: "landscape", label: "Presentation screen", detail: "16:9 landscape" },
  { key: "portrait", label: "Digital display", detail: "9:16 portrait" },
] as const;

function EventLinks({ links }: Pick<PmProps, "links">) {
  const [copied, setCopied] = useState("");
  const [manual, setManual] = useState("");
  async function copy(link: string) {
    const absolute = new URL(link, window.location.href).href;
    try {
      await navigator.clipboard.writeText(absolute);
      setCopied(link);
      setManual("");
    } catch {
      setCopied("");
      setManual(absolute);
    }
  }
  return (
    <section className="tpm-card tpm-links" id="tpm-event-links">
      <h2>Event links</h2>
      {destinations.map(({ key, label, detail }) => (
        <div className="tpm-link-row" key={key}>
          <a href={links[key]} target="_blank" rel="noreferrer">{label} <span aria-hidden="true">↗</span><small>{detail}</small></a>
          <button type="button" aria-label={`Copy ${label} link`} onClick={() => copy(links[key])}>{copied === links[key] ? "Copied" : "Copy"}</button>
        </div>
      ))}
      {manual && <label className="tpm-manual">Select and copy this link<input readOnly value={manual} autoFocus onFocus={e => e.currentTarget.select()} /></label>}
      <span className="tpm-sr" role="status">{copied && "Link copied"}</span>
    </section>
  );
}

export default function PmPanel({ board, send, busy, links, eventInfo, readyBy, archived, dashboardHref, trackDrafts = false }: PmProps) {
  const [selectedDayId, setSelectedDayId] = useState("");
  const [dayForm, setDayForm] = useState<"add" | "rename" | null>(null);
  const [editing, setEditing] = useState("");
  const [dragging, setDragging] = useState("");
  const [dropTarget, setDropTarget] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const [moveReceipt, setMoveReceipt] = useState("");
  const [dayLabel, setDayLabel] = useState("");
  const [error, setError] = useState("");
  const dayFormId = useId();
  const dayFormTrigger = useRef<HTMLButtonElement | null>(null);
  async function save(action: TrialAction) {
    setError("");
    try {
      return await send(action);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Could not save that change. Please try again.");
      return null;
    }
  }
  const liveDay = board.days.find(item => item.id === board.activeDay);
  const day = board.days.find(item => item.id === selectedDayId) ?? liveDay ?? board.days[0];
  if (!day) return null;
  const tasks = board.tasks.filter(task => task.day === day.id);
  const nextDay = board.days[board.days.findIndex(item => item.id === day.id) + 1];
  const departments = departmentOptions([...(board.departments ?? []), ...board.tasks.map(task => task.department)]);
  const isLive = day.id === board.activeDay;
  const summary = progress(board, day.id);
  async function move(id: string, target: number) {
    const from = tasks.findIndex(task => task.id === id);
    if (busy || target < 0 || target >= tasks.length || from === -1 || from === target) return;
    const ids = tasks.map(task => task.id);
    ids.splice(from, 1);
    ids.splice(target, 0, id);
    if (await save({ type: "reorder", day: day.id, ids })) setAnnouncement(`${tasks[from].title} moved to position ${target + 1}.`);
  }
  async function moveToNextShift(task: TrialTask) {
    if (busy || task.done || !nextDay || editing === task.id) return;
    setMoveReceipt("");
    const result = await save({ type: "moveToNextShift", id: task.id });
    if (result) {
      const movedTask = result.tasks.find(item => item.id === task.id);
      const destination = result.days.find(item => item.id === movedTask?.day);
      setMoveReceipt(`“${task.title}” moved to ${destination?.label ?? nextDay.label}.`);
    }
  }
  function openDayForm(mode: "add" | "rename", trigger: HTMLButtonElement) {
    setError("");
    if (dayForm === mode) { setDayForm(null); return; }
    dayFormTrigger.current = trigger;
    setSelectedDayId(day.id);
    setDayLabel(mode === "rename" ? day.label : "");
    setDayForm(mode);
  }
  function closeDayForm() {
    setDayForm(null);
    setError("");
    requestAnimationFrame(() => dayFormTrigger.current?.focus());
  }
  async function saveDay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = dayLabel.trim();
    if (!label || !dayForm || busy) return;
    const result = await save(dayForm === "rename" ? { type: "renameDay", day: day.id, label } : { type: "addDay", label });
    if (!result) return;
    if (dayForm === "add") {
      const newDays = result.days.filter(item => !board.days.some(previous => previous.id === item.id));
      const addedDay = newDays.find(item => item.label === label) ?? (newDays.length === 1 ? newDays[0] : undefined);
      if (addedDay) setSelectedDayId(addedDay.id);
      setEditing("");
      setAnnouncement(`${addedDay?.label ?? label} added to the event.`);
    } else {
      setAnnouncement(`Day renamed to ${label}.`);
    }
    closeDayForm();
  }
  return (
    <div className="trial-pm">
      <header className="tpm-header">
        <div className="tpm-header-inner"><StormBrand />{dashboardHref ? <a className="tpm-header-label" href={dashboardHref}>All GIFFs</a> : <span className="tpm-header-label">PM control</span>}</div>
      </header>
      <main className="tpm-main">
        <div className="tpm-title">
          <div><p>Event control</p><h1>{board.name}</h1></div>
          <a href="#tpm-event-links" className="tpm-links-shortcut">Event links ↓</a>
        </div>
        {eventInfo}
        {!archived && <ReadyByEditor readyBy={readyBy} busy={busy} trackDrafts={trackDrafts}
          onSave={value => send({ type: "setReadyBy", readyBy: value })} />}
        <div className="tpm-daybar">
          <label>Plan day
            <select aria-label="Plan day" value={day.id} onChange={e => { setSelectedDayId(e.target.value); setDayForm(null); setEditing(""); setAnnouncement(""); setMoveReceipt(""); setError(""); }} disabled={busy}>
              {board.days.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <button type="button" aria-controls={dayForm === "rename" ? dayFormId : undefined} aria-expanded={dayForm === "rename"} onClick={e => openDayForm("rename", e.currentTarget)} disabled={busy}>Rename day</button>
          <button type="button" aria-controls={dayForm === "add" ? dayFormId : undefined} aria-expanded={dayForm === "add"} onClick={e => openDayForm("add", e.currentTarget)} disabled={busy || board.days.length >= 30}>+ Add day</button>
          <div className="tpm-live-controls">
            {liveDay && <span className="tpm-live" role="status"><i aria-hidden="true" /><span><strong>{liveDay.label}</strong> is live for crew and both screens</span></span>}
            {!isLive && <button type="button" className="tpm-activate" disabled={busy} onClick={() => save({ type: "activate", day: day.id })}>Make {day.label} live</button>}
          </div>
        </div>
        {dayForm && <form ref={trackDrafts ? registerDraftForm : undefined} key={dayForm} className="tpm-day-form" id={dayFormId} aria-label={dayForm === "rename" ? "Rename selected day" : "Add a day"} onSubmit={saveDay}
          onKeyDown={e => { if (e.key === "Escape" && !busy) { e.preventDefault(); closeDayForm(); } }}>
          <label>Day name<input name="label" autoFocus maxLength={50} placeholder="e.g. Tuesday morning" value={dayLabel} onFocus={e => e.currentTarget.select()} onChange={e => setDayLabel(e.target.value)} required disabled={busy} /></label>
          <button className="tpm-primary" type="submit" disabled={busy || !dayLabel.trim()}>{dayForm === "rename" ? "Save name" : "Add day"}</button>
          <button type="button" disabled={busy} onClick={closeDayForm}>Cancel</button>
        </form>}
        {error && <p className="tpm-error" role="alert">{error}</p>}
        <div className="tpm-workspace">
          <section className="tpm-card tpm-running-order" aria-label="Jobs">
            <div className="tpm-order-head">
              <p>{tasks.length ? `${summary.done} of ${summary.total} jobs complete · ${summary.percent}% of planned work` : day.label}</p>
              <a className="tpm-add-shortcut" href="#tpm-add-jobs">+ Add jobs</a>
            </div>
            {tasks.length > 0 && <progress className="tpm-progress" value={summary.percent} max={100} aria-label={`Planned work complete for ${day.label}`} />}
            {moveReceipt && <p className="tpm-move-receipt" role="status">{moveReceipt}</p>}
            {!nextDay && tasks.some(task => !task.done) && <p className="tpm-next-shift-hint">Add another day to move jobs to the next shift.</p>}
            {!tasks.length && <p className="tpm-empty">Add the first job for {day.label}.</p>}
            <ol className="tpm-jobs">
              {tasks.map((task, i) => (
                <li key={task.id} className={`tpm-job ${dropTarget === task.id && dragging !== task.id ? "tpm-drop" : ""}`}
                  onDragOver={e => { if (dragging && !busy) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDropTarget(task.id); } }}
                  onDrop={e => { if (dragging) { e.preventDefault(); void move(dragging, i); setDragging(""); setDropTarget(""); } }}>
                  <div className="tpm-job-line">
                    <span className="tpm-handle" title="Drag to reorder" aria-hidden="true" draggable={!busy && !editing}
                      onDragStart={e => { e.dataTransfer.setData("text/plain", task.id); e.dataTransfer.effectAllowed = "move"; setDragging(task.id); }}
                      onDragEnd={() => { setDragging(""); setDropTarget(""); }}>⠿</span>
                    <span className="tpm-number">{i + 1}</span>
                    <div className="tpm-job-body"><strong>{task.title}</strong>
                      <span className="tpm-department-tag">{task.department || ANYONE}</span>
                      <small>{[task.location, `${task.hours}h × ${task.people} ${task.people === 1 ? "person" : "people"}`].filter(Boolean).join(" · ")}
                      {task.done && <span className="tpm-done"> · Done{task.completedBy ? ` by ${task.completedBy}` : ""}</span>}
                      {!task.done && task.waiting && <span className="tpm-held"> · On hold</span>}</small>
                      {!task.done && <button type="button" className="tpm-next-shift" disabled={busy || !nextDay || editing === task.id}
                        aria-label={nextDay ? `Move ${task.title} to ${nextDay.label}` : `Move ${task.title} to next shift`}
                        title={editing === task.id ? "Save or cancel your edits before moving this job" : nextDay ? `Move to ${nextDay.label}` : "Add another day first"}
                        onClick={() => moveToNextShift(task)}>Move to next shift <span aria-hidden="true">→</span>
                        {nextDay && <span className="tpm-next-shift-destination">{nextDay.label}</span>}</button>}
                      {task.done && <button type="button" className="tpm-undo" disabled={busy}
                        aria-label={`Undo completion for ${task.title}`}
                        onClick={async () => {
                          if (await save({ type: "reopen", id: task.id })) setAnnouncement(`Completion undone for ${task.title}.`);
                        }}>Undo completion</button>}
                    </div>
                    <div className="tpm-row-actions">
                      <button type="button" aria-label={`Move ${task.title} up`} title="Move up" disabled={busy || i === 0} onClick={() => move(task.id, i - 1)}>↑</button>
                      <button type="button" aria-label={`Move ${task.title} down`} title="Move down" disabled={busy || i === tasks.length - 1} onClick={() => move(task.id, i + 1)}>↓</button>
                      <button type="button" className="tpm-edit" disabled={busy} aria-label={`Edit ${task.title}`} aria-expanded={editing === task.id} onClick={() => setEditing(editing === task.id ? "" : task.id)}>Edit</button>
                    </div>
                  </div>
                  {editing === task.id && <JobEditor task={task} days={board.days} departments={departments} busy={busy} send={save} trackDrafts={trackDrafts} onClose={() => setEditing("")} />}
                </li>
              ))}
            </ol>
            <span className="tpm-sr" role="status">{announcement}</span>
          </section>
          <aside className="tpm-aside">
            <AddJobs key={day.id} day={day.id} label={day.label} departments={departments} send={save} busy={busy} trackDrafts={trackDrafts} />
            <EventLinks links={links} />
          </aside>
        </div>
      </main>
    </div>
  );
}
