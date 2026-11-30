import { londonInputToIso } from "../../lib/london-time.ts";
import { ANYONE, departmentKey, departmentOptions } from "../../lib/departments.ts";

export type TrialTask = {
  id: string;
  day: string;
  title: string;
  location: string;
  people: number;
  hours: number;
  waiting: boolean;
  done: boolean;
  completedBy: string;
  completedAt?: string | null;
  version?: string;
  details?: string;
  department?: string;
  assignee?: string | null;
  blockedReason?: string;
  priority?: "high" | "normal" | "low";
};

export type TrialBoard = {
  name: string;
  readyBy?: string | null;
  activeDay: string;
  days: { id: string; label: string }[];
  tasks: TrialTask[];
  departments?: string[];
};

type JobFields = Pick<TrialTask, "day" | "location" | "people" | "hours" | "details" | "department">;
export type TrialAction =
  | ({ type: "add"; titles: string[] } & JobFields)
  | ({ type: "edit"; id: string; title: string; waiting: boolean } & JobFields)
  | { type: "reorder"; day: string; ids: string[] }
  | { type: "moveToNextShift"; id: string }
  | { type: "activate"; day: string }
  | { type: "addDay"; label: string }
  | { type: "renameDay"; day: string; label: string }
  | { type: "setReadyBy"; readyBy: string }
  | ({ type: "complete"; id: string; taskVersion?: string } & ({ completedBy: string } | { initials: string }))
  | { type: "reopen" | "remove"; id: string };

export function progress(board: TrialBoard, day: string) {
  const tasks = board.tasks.filter(t => t.day === day);
  const finished = tasks.filter(t => t.done);
  const weight = (list: TrialTask[]) => list.reduce((sum, t) => sum + t.hours * t.people, 0);
  const remaining = tasks.length - finished.length;
  const percent = tasks.length ? Math.min(remaining ? 99 : 100, Math.round(100 * weight(finished) / weight(tasks))) : 0;
  return { done: finished.length, total: tasks.length, remaining, percent };
}

export class TrialInputError extends Error {}
export class TaskChangedError extends Error {
  constructor() { super("This job has changed. Check the latest job before confirming it."); }
}

function requireInput(ok: unknown, message: string): asserts ok {
  if (!ok) throw new TrialInputError(message);
}

function clean(value: unknown, max: number, required: boolean, label: string) {
  requireInput(typeof value === "string" && value.trim().length <= max && (!required || value.trim().length), `Check the ${label} (up to ${max} characters).`);
  return value.trim();
}

export function taskDescription(value: unknown, saved = "") {
  if (value === undefined || value === saved) return saved;
  const details = clean(value, 1200, false, "job description");
  requireInput(!details.includes("\u0000"), "Check the job description.");
  return details;
}

function taskDepartment(value: unknown, names: string[] = [], saved = ANYONE) {
  if (value === undefined) return saved;
  const name = clean(value, 50, false, "department");
  requireInput([...name].every(char => char >= " " && char !== "\u007f"), "Enter the department on one line.");
  const label = name.normalize("NFC").replace(/\s+/g, " ") || ANYONE;
  return departmentOptions(names).find(item => departmentKey(item) === departmentKey(label)) ?? label;
}

export function applyAction(board: TrialBoard, action: TrialAction): TrialBoard {
  requireInput(action && typeof action === "object", "Choose a valid action.");
  if (action.type === "setReadyBy") {
    requireInput(typeof action.readyBy === "string", "Choose a ready-by date and time or clear it.");
    let readyBy: string | null;
    try {
      readyBy = londonInputToIso(action.readyBy);
    } catch (error) {
      throw new TrialInputError(error instanceof Error ? error.message : "Choose a valid ready-by date and time.");
    }
    return readyBy === (board.readyBy ?? null) ? board : { ...board, readyBy };
  }
  if (["activate", "renameDay", "reorder", "edit", "add"].includes(action.type)) {
    requireInput("day" in action && board.days.some(d => d.id === action.day), "Choose a day on this board.");
  }
  if (action.type === "activate") return { ...board, activeDay: action.day };
  if (action.type === "addDay" || action.type === "renameDay") {
    const label = clean(action.label, 50, true, "day name");
    const dayId = action.type === "renameDay" ? action.day : undefined;
    requireInput(!board.days.some(d => d.id !== dayId && d.label.toLowerCase() === label.toLowerCase()), "That day already exists.");
    if (action.type === "renameDay") {
      if (board.days.some(d => d.id === dayId && d.label === label)) return board;
      return { ...board, days: board.days.map(d => d.id === dayId ? { ...d, label } : d) };
    }
    requireInput(board.days.length < 30, "This trial supports up to 30 days.");
    return { ...board, days: [...board.days, { id: crypto.randomUUID(), label }] };
  }
  if (action.type === "reorder") {
    const tasks = board.tasks.filter(t => t.day === action.day);
    const byId = new Map(tasks.map(t => [t.id, t]));
    requireInput(Array.isArray(action.ids) && action.ids.length === tasks.length && new Set(action.ids).size === tasks.length && action.ids.every(id => byId.has(id)), "The list has changed. Try moving the job again.");
    let index = 0;
    return { ...board, tasks: board.tasks.map(t => t.day === action.day ? byId.get(action.ids[index++])! : t) };
  }
  if (action.type === "add" || action.type === "edit") {
    const location = clean(action.location, 80, false, "location");
    requireInput(Number.isInteger(action.people) && action.people >= 1 && action.people <= 100, "Enter between 1 and 100 people.");
    requireInput(Number.isFinite(action.hours) && action.hours >= 0.25 && action.hours <= 48, "Enter between 0.25 and 48 hours.");
    const fields = { day: action.day, location, people: action.people, hours: action.hours };
    if (action.type === "add") {
      const details = taskDescription(action.details);
      const department = taskDepartment(action.department, board.departments);
      requireInput(Array.isArray(action.titles) && action.titles.length > 0 && action.titles.length <= 60, "Add between 1 and 60 jobs at a time.");
      requireInput(board.tasks.length + action.titles.length <= 200, "This trial supports up to 200 jobs.");
      const added = action.titles.map(value => ({ id: crypto.randomUUID(), ...fields, details, department, title: clean(value, 140, true, "job title"), waiting: false, done: false, completedBy: "" }));
      return { ...board, departments: departmentOptions([...(board.departments ?? []), department]), tasks: [...board.tasks, ...added] };
    }
    const title = clean(action.title, 140, true, "job title");
    const job = board.tasks.find(t => t.id === action.id);
    requireInput(typeof action.waiting === "boolean" && job, "Choose a job on this board.");
    const details = taskDescription(action.details, job.details);
    const department = taskDepartment(action.department, board.departments, job.department);
    return { ...board, departments: departmentOptions([...(board.departments ?? []), department]), tasks: board.tasks.map(t => t.id === action.id ? { ...t, ...fields, details, department, title, waiting: action.waiting, version: crypto.randomUUID() } : t) };
  }
  const task = "id" in action && board.tasks.find(t => t.id === action.id);
  requireInput(task, "Choose a job on this board.");
  if (action.type === "remove") return { ...board, tasks: board.tasks.filter(t => t.id !== task.id) };
  if (action.type === "moveToNextShift") {
    requireInput(!task.done, "Completed jobs stay on their original shift. Undo completion before moving this job.");
    const dayIndex = board.days.findIndex(day => day.id === task.day);
    const nextDay = dayIndex >= 0 ? board.days[dayIndex + 1] : undefined;
    requireInput(nextDay, "Add another day or shift before moving this job.");
    return { ...board, tasks: [...board.tasks.filter(item => item.id !== task.id),
      { ...task, day: nextDay.id, version: crypto.randomUUID() }] };
  }
  let updated: TrialTask;
  if (action.type === "complete") {
    requireInput(task.day === board.activeDay && !task.waiting, "This job is not available on the live shift.");
    const completedBy = clean("completedBy" in action ? action.completedBy : action.initials, 80, true, "crew member’s name");
    requireInput([...completedBy].every(char => char >= " " && char !== "\u007f"), "Enter your name on one line.");
    if (task.done) return board;
    if (action.taskVersion !== undefined && action.taskVersion !== (task.version ?? "")) throw new TaskChangedError();
    updated = { ...task, done: true, completedBy, completedAt: new Date().toISOString() };
  } else {
    requireInput(action.type === "reopen", "Choose a valid action.");
    if (!task.done) return board;
    updated = { ...task, done: false, completedBy: "", completedAt: null, version: crypto.randomUUID() };
  }
  return { ...board, tasks: board.tasks.map(t => t.id === task.id ? updated : t) };
}
