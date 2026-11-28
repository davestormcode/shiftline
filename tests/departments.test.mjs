import assert from "node:assert/strict";
import test from "node:test";
import { applyAction } from "../app/trial/model.ts";
import { exampleBoard } from "../app/trial/example.ts";
import { ANYONE, departmentOptions, matchesDepartment } from "../lib/departments.ts";

const add = { type: "add", day: "monday", location: "", hours: 1, people: 2, titles: ["Focus lights", "Check dimmers"] };

test("Anyone is permanent and new or older jobs default to it", () => {
  assert.deepEqual(departmentOptions(), [ANYONE]);
  assert.deepEqual(departmentOptions(["lighting", "Lighting", " ANYONE ", "Sound"]), [ANYONE, "lighting", "Sound"]);
  const board = applyAction(exampleBoard(10), add);
  assert.deepEqual(board.tasks.slice(-2).map(task => task.department), [ANYONE, ANYONE]);
  assert.equal(matchesDepartment({}, ANYONE), true);
  assert.equal(applyAction(exampleBoard(10), { ...add, department: " ANYONE " }).tasks.at(-1).department, ANYONE);
});

test("departments are normalised, reused and applied to every job in a batch", () => {
  const board = applyAction(exampleBoard(10), { ...add, department: "  Lighting  " });
  assert.deepEqual(board.tasks.slice(-2).map(task => task.department), ["Lighting", "Lighting"]);
  assert.deepEqual(board.departments, [ANYONE, "Lighting"]);
  const reused = applyAction(board, { ...add, department: "LIGHTING" });
  assert.equal(reused.tasks.at(-1).department, "Lighting");
  assert.deepEqual(reused.departments, board.departments);
  const spaced = applyAction(board, { ...add, department: "Stage   Management" });
  assert.equal(spaced.tasks.at(-1).department, "Stage Management");
  assert.equal(applyAction(spaced, { ...add, department: "stage management" }).tasks.at(-1).department, "Stage Management");
  for (const department of [null, false, 42, "x".repeat(51), "Light\ning", "Light\u0000ing", "Light\u007fing"]) {
    assert.throws(() => applyAction(board, { ...add, department }), /department/);
  }
});

test("editing can retag or clear a department, while older clients preserve it", () => {
  const board = applyAction(exampleBoard(10), { ...add, department: "Lighting" });
  const job = board.tasks.at(-1);
  const edit = { type: "edit", ...job, title: "Check lighting", waiting: false };
  delete edit.department;
  assert.equal(applyAction(board, edit).tasks.at(-1).department, "Lighting");
  const changed = applyAction(board, { ...edit, department: "Sound" });
  assert.equal(changed.tasks.at(-1).department, "Sound");
  assert.notEqual(changed.tasks.at(-1).version, job.version);
  assert.deepEqual(changed.departments, [ANYONE, "Lighting", "Sound"]);
  assert.equal(applyAction(changed, { ...edit, department: "" }).tasks.at(-1).department, ANYONE);
  assert.deepEqual(applyAction(changed, { type: "remove", id: job.id }).departments, changed.departments);
});

test("crew filtering includes Anyone optionally and keeps ready, held and completed tags consistent", () => {
  const tasks = [
    { id: 1, department: "Lighting" },
    { id: 2, department: "Lighting", waiting: true },
    { id: 3, department: "Lighting", done: true },
    { id: 4, department: ANYONE },
    { id: 5 },
    { id: 6, department: "Sound" },
  ];
  const ids = (selected, includeAnyone) => tasks.filter(task => matchesDepartment(task, selected, includeAnyone)).map(task => task.id);
  assert.deepEqual(ids(""), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(ids("lighting"), [1, 2, 3, 4, 5]);
  assert.deepEqual(ids("Lighting", false), [1, 2, 3]);
  assert.deepEqual(ids(ANYONE), [4, 5]);
  assert.deepEqual(ids("Scenic", false), []);
});
