import assert from "node:assert/strict";
import test from "node:test";
import { applyAction, progress } from "../app/trial/model.ts";
import { exampleBoard } from "../app/trial/example.ts";
import { trialLink } from "../app/trial/links.ts";

test("a crew tick counts planned person-hours and cannot complete held or future work", () => {
  const board = exampleBoard(10);
  const complete = task => ({ type: "complete", id: task.id, initials: "" });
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
  assert.equal(applyAction(tuesday, { type: "complete", id: tuesday.tasks.at(-1).id, initials: "" }).tasks.at(-1).done, true);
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
