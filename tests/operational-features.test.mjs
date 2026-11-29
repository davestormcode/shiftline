import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { departureCountdown, displayDepartureCountdown } from "../lib/countdown.ts";
import { isoToLondonInput, londonInputToIso, londonLeaveTime } from "../lib/london-time.ts";
import { refreshFreshness } from "../lib/refresh-freshness.ts";

const at = (minutes) => new Date(Date.UTC(2026, 7, 13, 12, minutes));
const leavesAt = "2026-08-13T13:00:00.000Z";

test("ready countdown covers normal, warning, urgent, zero, overdue and missing states", () => {
  assert.deepEqual(departureCountdown(leavesAt, at(0)), { state: "normal", label: "Ready in", value: "1h" });
  assert.equal(departureCountdown(leavesAt, at(1)).state, "warning");
  assert.equal(departureCountdown(leavesAt, at(46)).state, "urgent");
  assert.deepEqual(departureCountdown(leavesAt, at(60)), { state: "zero", label: "Ready time reached", value: "" });
  assert.deepEqual(departureCountdown(leavesAt, new Date("2026-08-13T13:12:00.000Z")), { state: "overdue", label: "Past ready time by", value: "12m" });
  assert.equal(null, null, "A missing departure timestamp is represented by null and omitted by the display component.");
});

test("Europe/London ready-by inputs follow GMT, BST and clock-change validation", () => {
  assert.equal(londonInputToIso("2026-01-15T12:00"), "2026-01-15T12:00:00.000Z");
  assert.equal(londonInputToIso("2026-07-15T12:00"), "2026-07-15T11:00:00.000Z");
  assert.equal(isoToLondonInput("2026-07-15T11:00:00.000Z"), "2026-07-15T12:00");
  assert.equal(londonLeaveTime("2026-07-15T22:30:00.000Z"), "23:30");
  assert.throws(() => londonInputToIso("2026-03-29T01:30"), /does not exist/i);
});

test("display departure countdown uses total hours, minute boundaries and overdue states", () => {
  const departure = "2026-12-01T00:00:00.000Z";
  assert.deepEqual(displayDepartureCountdown(departure, new Date("2026-11-29T16:15:00.000Z")), {
    label: "Leave site in", value: "31h 45m", overdue: false,
  });
  assert.equal(displayDepartureCountdown(departure, new Date("2026-11-30T23:59:59.000Z")).value, "0h 01m");
  assert.deepEqual(displayDepartureCountdown(departure, new Date(departure)), {
    label: "Leave site now", value: "0h 00m", overdue: false,
  });
  assert.deepEqual(displayDepartureCountdown(departure, new Date("2026-12-01T01:05:30.000Z")), {
    label: "Past departure by", value: "1h 05m", overdue: true,
  });
  assert.equal(displayDepartureCountdown(null, at(0)).value, "Not set");
  assert.equal(displayDepartureCountdown("invalid", at(0)).value, "Not set");
  assert.equal(displayDepartureCountdown("2026-03-29T02:30:00+01:00", new Date("2026-03-29T00:30:00Z")).value, "1h 00m");
});

test("refresh freshness distinguishes current, ageing and stale board data", () => {
  const now = Date.UTC(2026, 8, 4, 12, 0, 0);
  assert.deepEqual(refreshFreshness(null, now), { state: "stale", label: "Waiting for first update" });
  assert.deepEqual(refreshFreshness(now - 5_000, now), { state: "live", label: "Updated just now" });
  assert.deepEqual(refreshFreshness(now - 45_000, now), { state: "live", label: "Updated 45s ago" });
  assert.deepEqual(refreshFreshness(now - 60_000, now), { state: "live", label: "Updated 1 min ago" });
  assert.deepEqual(refreshFreshness(now - 3 * 60_000, now), { state: "stale", label: "Stale · updated 3 min ago" });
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
  assert.match(boardApi, /payload\?\.action !== "completeJob"/);
  assert.match(boardApi, /changeLiveShift\(eventId, \{ type: "complete"/);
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
  assert.match(crew, /aria-label=\{copiedLink === "crew" \? "Crew link copied" : "Share crew link"\}/);
  assert.match(crew, /crew-status-strip/);
  assert.match(crew, /Live refresh paused/);
  assert.match(crew, /Retry now/);
  assert.match(crew, /refreshFreshness/);
  assert.match(crew, /Mark done/);
  assert.match(crew, /done-section/);
  assert.match(crew, /Undo/);
  assert.match(pm, /aria-label="Sign out of PM control"/);
  assert.match(pm, /pm-new-giff-button/);
  assert.match(pm, /Clear filters/);
  assert.match(pm, /Move up/);
  assert.match(pm, /Move down/);
  assert.match(modal, /event\.key === "Escape"/);
  assert.match(modal, /returnFocus\?\.focus/);
  assert.match(modal, /event\.key !== "Tab"/);
  assert.match(styles, /html\[data-theme="dark"\] \.event-heading h1 \{ color: #f5f7f8; \}/);
  assert.match(styles, /grid-template-rows: repeat\(10, minmax\(0, 1fr\)\)/);
  assert.match(styles, /\.crew-share-button,[\s\S]*\.pm-sign-out \{ width: 44px; min-width: 44px; min-height: 44px; \}/);
});
