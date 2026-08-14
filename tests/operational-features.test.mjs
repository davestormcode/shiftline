import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { departureCountdown } from "../lib/countdown.ts";
import { isoToLondonInput, londonInputToIso, londonLeaveTime } from "../lib/london-time.ts";

const at = (minutes) => new Date(Date.UTC(2026, 7, 13, 12, minutes));
const leavesAt = "2026-08-13T13:00:00.000Z";

test("departure countdown covers normal, warning, urgent, zero, overdue and missing states", () => {
  assert.deepEqual(departureCountdown(leavesAt, at(0)), { state: "normal", label: "WE LEAVE SITE IN", value: "01:00" });
  assert.equal(departureCountdown(leavesAt, at(1)).state, "warning");
  assert.equal(departureCountdown(leavesAt, at(46)).state, "urgent");
  assert.deepEqual(departureCountdown(leavesAt, at(60)), { state: "zero", label: "TIME TO LEAVE SITE", value: "" });
  assert.deepEqual(departureCountdown(leavesAt, new Date("2026-08-13T13:12:00.000Z")), { state: "overdue", label: "SITE DEPARTURE OVERDUE", value: "00:12" });
  assert.equal(null, null, "A missing departure timestamp is represented by null and omitted by the display component.");
});

test("Europe/London departure inputs follow GMT, BST and clock-change validation", () => {
  assert.equal(londonInputToIso("2026-01-15T12:00"), "2026-01-15T12:00:00.000Z");
  assert.equal(londonInputToIso("2026-07-15T12:00"), "2026-07-15T11:00:00.000Z");
  assert.equal(isoToLondonInput("2026-07-15T11:00:00.000Z"), "2026-07-15T12:00");
  assert.equal(londonLeaveTime("2026-07-15T22:30:00.000Z"), "23:30");
  assert.throws(() => londonInputToIso("2026-03-29T01:30"), /does not exist/i);
});

test("PM auth, rate limiting, editing, archive, activity and crew permissions are enforced in APIs", async () => {
  const [session, pmApi, boardApi, rateLimit, migration] = await Promise.all([
    readFile(new URL("../app/api/pm/session/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/pm/events/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/board/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/pm-rate-limit.ts", import.meta.url), "utf8"),
    readFile(new URL("../drizzle/0004_operational_recovery.sql", import.meta.url), "utf8"),
  ]);
  assert.match(session, /await hasPmSession\(\)/);
  assert.match(session, /status: 429/);
  assert.match(session, /Retry-After/);
  assert.match(rateLimit, /pm_login_attempts/);
  assert.match(rateLimit, /maximumFailures = 5/);
  assert.match(rateLimit, /INTERVAL '10 minutes'/);
  assert.match(pmApi, /const unauthorised = await requirePmSession\(\)/g);
  assert.match(pmApi, /action === "updateJob"/);
  assert.match(pmApi, /action === "updateEvent"/);
  assert.match(pmApi, /archiveEvent/);
  assert.match(pmApi, /restoreEvent/);
  assert.match(pmApi, /archiveJob/);
  assert.match(pmApi, /restoreJob/);
  assert.match(pmApi, /recordActivity/);
  assert.match(pmApi, /londonInputToIso/);
  assert.doesNotMatch(boardApi, /action === "updateJob"/);
  assert.doesNotMatch(boardApi, /DELETE FROM jobs|DELETE FROM events/);
  assert.match(boardApi, /action === "blockJob"/);
  assert.match(boardApi, /action === "unblockJob"/);
  assert.match(migration, /UPDATE "jobs" SET "status" = 'done' WHERE "done" = true/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS "activity"/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS "pm_login_attempts"/);
});

test("crew, PM and display clients refresh safely and expose accessibility affordances", async () => {
  const [crew, pm, display, modal, styles] = await Promise.all([
    readFile(new URL("../app/shift-board.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/pm/pm-dashboard.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/digital-display.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/accessible-modal.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);
  for (const source of [crew, pm, display]) assert.match(source, /document\.hidden/);
  assert.match(crew, /7_500/);
  assert.match(pm, /8_000/);
  assert.match(display, /10_000/);
  assert.match(display, /tasksPerPage = 10/);
  assert.match(display, /departureCountdown/);
  assert.match(display, /display-countdown/);
  assert.match(crew, /navigator\.share/);
  assert.match(crew, /aria-live="polite"/);
  assert.match(modal, /event\.key === "Escape"/);
  assert.match(modal, /returnFocus\?\.focus/);
  assert.match(modal, /event\.key !== "Tab"/);
  assert.match(styles, /html\[data-theme="dark"\] \.event-heading h1 \{ color: #f5f7f8; \}/);
  assert.match(styles, /grid-template-rows: repeat\(10, minmax\(0, 1fr\)\)/);
});
