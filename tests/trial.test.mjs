import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, progress } from "../app/trial/model.ts";
import { exampleBoard } from "../app/trial/example.ts";
import { trialLink } from "../app/trial/links.ts";

test("a crew tick counts planned person-hours and cannot complete held or future work", () => {
  const board = exampleBoard(10);
  const complete = task => ({ type: "complete", id: task.id, completedBy: "Kim" });
  const [stage, carpet] = board.tasks;
  assert.throws(() => applyAction(board, complete(carpet)), /not available/);
  assert.throws(() => applyAction(board, complete(board.tasks.at(-1))), /not available/);
  const next = applyAction(board, complete(stage));
  assert.deepEqual(progress(next, "monday"), { done: 1, total: 10, remaining: 9, percent: 32 });
  assert.equal(applyAction(next, complete(stage)), next);
  assert.equal(progress(next, "tuesday").percent, 0);
});

test("PM reordering preserves other days and switching days unlocks only the selected shift", () => {
  const board = exampleBoard(60);
  const ids = board.tasks.filter(t => t.day === "monday").map(t => t.id).reverse();
  const moved = applyAction(board, { type: "reorder", day: "monday", ids });
  assert.deepEqual(moved.tasks.filter(t => t.day === "monday").map(t => t.id), ids);
  assert.deepEqual(moved.tasks.filter(t => t.day === "tuesday"), board.tasks.filter(t => t.day === "tuesday"));
  assert.throws(() => applyAction(board, { type: "reorder", day: "monday", ids: ids.slice(1) }));
  assert.throws(() => applyAction(board, { type: "activate" }));
  const tuesday = applyAction(moved, { type: "activate", day: "tuesday" });
  assert.equal(applyAction(tuesday, { type: "complete", id: tuesday.tasks.at(-1).id, completedBy: "Kim" }).tasks.at(-1).done, true);
});

test("moving to the next shift preserves the job and appends it without changing the live shift", () => {
  const board = exampleBoard(10);
  const task = { ...board.tasks[1], details: "Keep this description", department: "Lighting", hours: 1.75,
    assignee: "Alex", priority: "high", blockedReason: "Waiting for access", version: "before-move" };
  board.tasks[1] = task;
  const moved = applyAction(board, { type: "moveToNextShift", id: task.id });
  const saved = moved.tasks.at(-1);
  assert.equal(moved.tasks.length, board.tasks.length);
  assert.equal(moved.activeDay, board.activeDay);
  assert.equal(moved.days, board.days);
  assert.equal(saved.day, board.days[1].id);
  assert.notEqual(saved.version, task.version);
  assert.deepEqual(saved, { ...task, day: board.days[1].id, version: saved.version });
  assert.deepEqual(moved.tasks.slice(0, -1), board.tasks.filter(item => item.id !== task.id));
  assert.equal(board.tasks[1], task, "The original board is not mutated");
  assert.equal(progress(moved, board.activeDay).total, 9);
  assert.equal(progress(moved, board.days[1].id).total, 6);
});

test("moving rejects completed jobs, unknown jobs and shifts without a following day", () => {
  const board = exampleBoard(10);
  const task = board.tasks[0];
  assert.throws(() => applyAction(board, { type: "moveToNextShift", id: "missing" }), /Choose a job/);
  assert.throws(() => applyAction(board, { type: "moveToNextShift", id: board.tasks.at(-1).id }), /Add another day/);
  const done = applyAction(board, { type: "complete", id: task.id, completedBy: "Alex" });
  assert.throws(() => applyAction(done, { type: "moveToNextShift", id: task.id }), /Completed jobs stay/);
  const invalid = { ...board, tasks: [{ ...task, day: "missing" }] };
  assert.throws(() => applyAction(invalid, { type: "moveToNextShift", id: task.id }), /Add another day/);
  const moved = applyAction(board, { type: "moveToNextShift", id: task.id });
  const live = applyAction(moved, { type: "activate", day: board.days[1].id });
  assert.throws(() => applyAction(live, { type: "complete", id: task.id, completedBy: "Alex", taskVersion: task.version ?? "" }), /job has changed/);
});

test("a named completion is idempotent and a stale confirmation cannot undo a PM reopen", () => {
  const board = exampleBoard(10);
  const job = board.tasks[0];
  const complete = { type: "complete", id: job.id, completedBy: "  Renée O’Brien  ", taskVersion: "" };
  for (const name of ["", "   ", null, "a".repeat(81), "Renée\u0000O’Brien"]) {
    assert.throws(() => applyAction(board, { ...complete, completedBy: name }), /name/);
  }
  assert.throws(() => applyAction(board, { type: "complete", id: job.id }), /name/);
  const done = applyAction(board, complete);
  assert.equal(done.tasks[0].completedBy, "Renée O’Brien");
  assert.equal(applyAction(done, { ...complete, completedBy: "Someone else" }), done);
  const reopened = applyAction(done, { type: "reopen", id: job.id });
  assert.equal(reopened.tasks[0].done, false);
  assert.equal(reopened.tasks[0].completedBy, "");
  assert.throws(() => applyAction(reopened, complete), /job has changed/);
  const confirmed = applyAction(reopened, { ...complete, taskVersion: reopened.tasks[0].version, completedBy: "Pat" });
  assert.equal(confirmed.tasks[0].completedBy, "Pat");
});

test("descriptions can be shared on add, edited or cleared and survive older edits", () => {
  const board = exampleBoard(10);
  const fields = { day: board.activeDay, location: "Stage", hours: 1, people: 2 };
  const details = "Use the left-hand input.\nLabel the spare.";
  const add = { type: "add", ...fields, titles: ["Mics", "Playback"], details };
  const added = applyAction(board, add);
  assert.deepEqual(added.tasks.slice(-2).map(t => t.details), [details, details]);
  assert.throws(() => applyAction(board, { ...add, details: "x".repeat(1201) }), /description/);
  const job = added.tasks.at(-1);
  const edit = { type: "edit", ...fields, title: "Playback check", id: job.id, waiting: false };
  const legacy = { ...added, tasks: added.tasks.map(t => t.id === job.id ? { ...t, details: "x".repeat(1500) } : t) };
  assert.equal(applyAction(legacy, edit).tasks.at(-1).details, "x".repeat(1500));
  assert.equal(applyAction(legacy, { ...edit, details: legacy.tasks.at(-1).details }).tasks.at(-1).details, "x".repeat(1500));
  assert.equal(applyAction(added, { ...edit, details: "New note" }).tasks.at(-1).details, "New note");
  assert.equal(applyAction(added, { ...edit, details: "" }).tasks.at(-1).details, "");
});

test("the event-wide ready-by uses London local time and can be cleared without changing the plan", () => {
  const board = exampleBoard(10);
  const set = readyBy => ({ type: "setReadyBy", readyBy });
  const ready = applyAction(board, set("2026-07-15T09:45"));
  assert.equal(ready.readyBy, "2026-07-15T08:45:00.000Z");
  assert.equal(ready.tasks, board.tasks);
  assert.equal(ready.days, board.days);
  assert.equal(ready.activeDay, board.activeDay);
  assert.equal(applyAction(ready, set("2026-07-15T09:45")), ready);
  assert.equal(applyAction(ready, set("")).readyBy, null);
  assert.equal(applyAction(board, set("")), board);
  for (const value of [null, undefined, false, "tomorrow", "2026-03-29T01:15"]) {
    assert.throws(() => applyAction(board, set(value)));
  }
});

test("crew and screen links carry preview access without exposing the PM key", () => {
  for (const view of ["crew", "landscape", "portrait"]) {
    const url = new URL(trialLink("https://example.com", "board", view, "access", "private"));
    assert.equal(url.searchParams.get("_vercel_share"), "access");
    assert.ok(!url.href.includes("private"));
  }
  const pm = new URL(trialLink("https://example.com", "board", "pm", "access", "private"));
  assert.ok(pm.hash.includes("key=private"));
  assert.ok(!pm.search.includes("private"));
});

test("renaming a live or future day keeps its ID, job history, order and live status", () => {
  const initial = exampleBoard(10);
  const board = applyAction(initial, { type: "complete", id: initial.tasks[0].id, initials: "DA" });
  for (const day of board.days) {
    const next = applyAction(board, { type: "renameDay", day: day.id, label: "  Show build  " });
    assert.deepEqual(next.days, board.days.map(d => d.id === day.id ? { ...d, label: "Show build" } : d));
    assert.equal(next.activeDay, board.activeDay);
    assert.equal(next.tasks, board.tasks);
    assert.deepEqual(progress(next, day.id), progress(board, day.id));
    assert.equal(applyAction(next, { type: "renameDay", day: day.id, label: "Show build" }), next);
    assert.equal(applyAction(next, { type: "renameDay", day: day.id, label: "Show Build" }).days.find(d => d.id === day.id).label, "Show Build");
  }
});

test("renaming rejects unknown days, empty or overlong names, and duplicates across days", () => {
  const board = exampleBoard(10);
  const [first, second] = board.days;
  const rename = (day, label) => applyAction(board, { type: "renameDay", day, label });
  assert.throws(() => rename("missing", "Monday"), /Choose a day/);
  assert.throws(() => rename(first.id, "  "), /day name/);
  assert.throws(() => rename(first.id, "a".repeat(51)), /day name/);
  assert.throws(() => rename(first.id, " " + second.label.toUpperCase() + " "), /already exists/);
});
