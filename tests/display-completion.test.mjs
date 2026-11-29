import assert from "node:assert/strict";
import test from "node:test";
import { completionPhase, newCompletions, COMPLETED_HOLD_MS, COMPLETED_EXIT_MS } from "../lib/display-completion.ts";
import { applyAction, progress } from "../app/trial/model.ts";

const completed = Date.parse("2026-11-29T18:00:00Z");
const task = { id: "paint", title: "Build the stage", day: "build", location: "Main room", people: 2, hours: 1, waiting: false, done: false, completedBy: "" };
const green = { ...task, done: true, completedBy: "Crew", completedAt: new Date(completed).toISOString() };
const board = { name: "Paint test", activeDay: "build", days: [{ id: "build", label: "Build" }], tasks: [task] };

test("a completed row remains green for five minutes then exits without changing completion", () => {
  assert.equal(completionPhase(task, completed), "pending");
  assert.equal(completionPhase(green, completed), "done");
  assert.equal(completionPhase(green, completed + COMPLETED_HOLD_MS - 1), "done");
  assert.equal(completionPhase(green, completed + COMPLETED_HOLD_MS), "leaving");
  assert.equal(completionPhase(green, completed + COMPLETED_HOLD_MS + COMPLETED_EXIT_MS - 1), "leaving");
  assert.equal(completionPhase(green, completed + COMPLETED_HOLD_MS + COMPLETED_EXIT_MS), "hidden");
  assert.equal(progress({ ...board, tasks: [green] }, "build").percent, 100);
  assert.equal(green.done, true);
});

test("refresh, duplicate updates, old completions and title edits do not repaint", () => {
  assert.deepEqual(newCompletions(null, [green], completed), []);
  assert.deepEqual(newCompletions([task], [green], completed).map(t => t.id), ["paint"]);
  assert.deepEqual(newCompletions([green], [green], completed + 1000), []);
  assert.deepEqual(newCompletions([green], [{ ...green, title: "Renamed", version: "new" }], completed + 1000), []);
  assert.deepEqual(newCompletions([task], [green], completed + COMPLETED_HOLD_MS), []);
  assert.equal(completionPhase({ ...green, completedAt: undefined }, completed), "hidden");
  assert.equal(completionPhase({ ...green, completedAt: "invalid" }, completed), "hidden");
  const again = { ...green, completedAt: new Date(completed + 5000).toISOString() };
  assert.deepEqual(newCompletions([green], [again], completed + 5000).map(t => t.id), ["paint"]);
});

test("trial completion timestamps are saved once and cleared when reopened", () => {
  const done = applyAction(board, { type: "complete", id: task.id, completedBy: "Crew" });
  assert.ok(Number.isFinite(Date.parse(done.tasks[0].completedAt)));
  const duplicate = applyAction(done, { type: "complete", id: task.id, completedBy: "Other crew" });
  assert.equal(duplicate, done);
  const reopened = applyAction(done, { type: "reopen", id: task.id });
  assert.equal(reopened.tasks[0].completedAt, null);
  assert.equal(completionPhase(reopened.tasks[0], Date.now()), "pending");
});
