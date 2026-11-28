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
