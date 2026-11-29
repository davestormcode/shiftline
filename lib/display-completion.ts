import type { TrialTask } from "../app/trial/model";

export const COMPLETED_HOLD_MS = 5 * 60_000;
export const COMPLETED_EXIT_MS = 900;
export const COMPLETED_PAINT_MS = 4000;

export function completionTime(task: TrialTask) {
  return task.done && task.completedAt ? Date.parse(task.completedAt) : NaN;
}

export function completionPhase(task: TrialTask, now: number) {
  if (!task.done) return "pending";
  const completed = completionTime(task);
  // Older completed tasks with no timestamp belong in history, not on the screen.
  if (!now || !Number.isFinite(completed)) return "hidden";
  const age = now - completed;
  if (age < COMPLETED_HOLD_MS) return "done";
  if (age < COMPLETED_HOLD_MS + COMPLETED_EXIT_MS) return "leaving";
  return "hidden";
}

export function newCompletions(previous: TrialTask[] | null, tasks: TrialTask[], now: number) {
  // Opening or refreshing a display shows recent green rows without replaying paint.
  if (!previous) return [];
  const before = new Map(previous.map(task => [task.id, task]));
  return tasks.filter(task => {
    const old = before.get(task.id);
    return completionPhase(task, now) === "done" && (!old?.done || old.completedAt !== task.completedAt);
  });
}
