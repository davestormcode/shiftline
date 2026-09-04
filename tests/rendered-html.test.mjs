import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("includes the finished STORM GIFF app shell, PM area, display, metadata, and genuine brand system", async () => {
  const [layout, openGraphImage, board, digitalDisplay, digitalDisplayPage, pmPage, pmDashboard, styles, stormBrand, stormLogo, themeToggle] = await Promise.all([
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/opengraph-image.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/shift-board.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/digital-display.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/events/[eventId]/display/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/pm/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/pm/pm-dashboard.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../app/storm-brand.tsx", import.meta.url), "utf8"),
    readFile(new URL("../public/storm-logo.svg", import.meta.url), "utf8"),
    readFile(new URL("../app/theme-toggle.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(layout, /STORM GIFF — Site tasks\. Clear owners\. Nothing forgotten\./i);
  assert.match(layout, /opengraph-image/);
  assert.match(openGraphImage, /width: 1200/);
  assert.match(openGraphImage, /height: 630/);
  assert.match(openGraphImage, /#141414/);
  assert.match(openGraphImage, /#c40014/);
  assert.match(openGraphImage, /Site tasks\. Clear owners\./);
  assert.match(layout, /storm-giff-theme/);
  assert.match(layout, /beforeInteractive/);
  assert.match(stormBrand, /next\/image/);
  assert.match(stormBrand, /\/storm-logo\.svg/);
  assert.match(stormLogo, /viewBox="0 0 543\.9 127\.4"/);
  assert.match(stormLogo, /#ac1f23/);
  assert.match(styles, /--font-body: Arial, Helvetica, sans-serif/);
  assert.match(styles, /--font-mono: ui-monospace/);
  assert.match(styles, /--storm-black: #17191a/);
  assert.match(styles, /--storm-red: #ac1f23/);
  assert.match(styles, /STORM platform alignment/);
  assert.match(themeToggle, /storm-giff-theme:v1/);
  assert.match(themeToggle, /prefers-color-scheme: dark/);
  assert.match(board, /ThemeToggle/);
  assert.match(pmDashboard, /ThemeToggle/);
  assert.match(board, /STORM/);
  assert.match(board, /GIFF/);
  assert.match(board, /Open PM control room/);
  assert.doesNotMatch(board, /Start a GIFF/);
  assert.match(board, /Add a task/);
  assert.match(board, /htmlFor="job-title">Task/);
  assert.match(board, /Crew link/);
  assert.match(board, /Digital display link/);
  assert.match(board, /1080 × 1920/);
  assert.match(board, /\/events\/\$\{boardEvent\.id\}\$\{suffix\}/);
  assert.match(board, /Assigned to/);
  assert.match(board, /High priority/);
  assert.match(board, /Needs doing/);
  assert.match(board, /job-card-action/);
  assert.match(board, /> Add task/);
  assert.match(board, /playCompletionPing/);
  assert.match(board, /AudioContext/);
  assert.match(board, /Undo this completion/);
  assert.match(board, /Undo completion/);
  assert.match(board, /PM dashboard/);
  assert.match(digitalDisplay, /tasksPerPage = 10/);
  assert.match(styles, /grid-template-rows: repeat\(10, minmax\(0, 1fr\)\)/);
  assert.match(digitalDisplay, /QRCodeSVG/);
  assert.match(digitalDisplay, /Crew link QR code/);
  assert.match(digitalDisplay, /Scan to update/);
  assert.match(digitalDisplay, /marginSize=\{4\}/);
  assert.match(digitalDisplay, /8_000/);
  assert.match(digitalDisplay, /Task page/);
  assert.match(digitalDisplay, /10_000/);
  assert.match(digitalDisplay, /Live output · updates every 10 seconds/);
  assert.doesNotMatch(digitalDisplay, /Recently completed/);
  assert.match(digitalDisplayPage, /DigitalDisplay/);
  assert.match(digitalDisplayPage, /crewUrl/);
  assert.match(digitalDisplayPage, /headers\(\)/);
  assert.match(digitalDisplayPage, /index: false/);
  assert.match(pmPage, /PmDashboard/);
  assert.match(pmDashboard, /Live GIFFs/);
  assert.match(pmDashboard, /Create a GIFF/);
  assert.match(pmDashboard, /htmlFor="new-giff-pm-name">PM name/);
  assert.match(pmDashboard, /PM: \{managedEvent\.pmName/);
  assert.match(pmDashboard, /Archive GIFF/);
  assert.match(pmDashboard, /Delete permanently/);
  assert.match(pmDashboard, /Edit task/);
  assert.match(pmDashboard, /Edit GIFF/);
  assert.match(pmDashboard, /Leave site at/);
  assert.match(pmDashboard, /Recent activity/);
  assert.match(pmDashboard, /Drag tasks into the running order/);
  assert.match(pmDashboard, /pm-new-giff-button/);
  assert.match(pmDashboard, /pm-create-modal/);
  assert.match(pmDashboard, /Showing <strong>/);
  assert.match(pmDashboard, /Clear filters/);
  assert.match(pmDashboard, /Move up/);
  assert.match(pmDashboard, /Move down/);
  assert.match(pmDashboard, /draggable/);
  assert.match(pmDashboard, /expandedEventIds/);
  assert.match(pmDashboard, /aria-expanded=\{expanded\}/);
  assert.match(pmDashboard, /hidden=\{!expanded\}/);
  assert.match(pmDashboard, /Show controls/);
  assert.doesNotMatch(`${layout}\n${board}\n${pmDashboard}`, /codex-preview|react-loading-skeleton|Your site is taking shape/i);
});

test("uses event-scoped shared storage and ships no starter preview", async () => {
  const [database, packageJson, schema, page, eventPage, api, pmApi, pmAuth, envExample] = await Promise.all([
    readFile(new URL("../db/index.ts", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/events/[eventId]/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/board/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/pm/events/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/pm-auth.ts", import.meta.url), "utf8"),
    readFile(new URL("../.env.example", import.meta.url), "utf8"),
  ]);

  assert.match(database, /DATABASE_URL/);
  assert.match(packageJson, /"@neondatabase\/serverless"/);
  assert.match(packageJson, /"qrcode\.react"/);
  assert.match(schema, /pgTable/);
  assert.match(schema, /events/);
  assert.match(schema, /jobs/);
  assert.match(schema, /priority/);
  assert.match(schema, /assignee/);
  assert.match(schema, /pmName/);
  assert.match(schema, /sortOrder/);
  assert.match(page, /LandingPage/);
  assert.match(eventPage, /eventId/);
  assert.match(api, /WHERE event_id = \$\{eventId\}/);
  assert.match(api, /CASE WHEN status = 'done' THEN 1 ELSE 0 END ASC/);
  assert.match(api, /completed_at END DESC NULLS LAST/);
  assert.doesNotMatch(api, /createEvent/);
  assert.doesNotMatch(api, /SELECT id, name, created_at\s+FROM events\s+ORDER BY/i);
  assert.match(pmApi, /DELETE FROM jobs/);
  assert.match(pmApi, /DELETE FROM events/);
  assert.match(pmApi, /deletedEventId/);
  assert.match(pmApi, /export async function PATCH/);
  assert.match(pmApi, /export async function POST/);
  assert.match(pmApi, /INSERT INTO events \(id, name, pm_name, departure_at, updated_at\)/);
  assert.match(pmApi, /sort_order/);
  assert.match(pmApi, /completed_at END DESC NULLS LAST/);
  assert.match(pmApi, /hasPmSession/);
  assert.match(pmAuth, /httpOnly: true/);
  assert.match(pmAuth, /accessCode\(\)\.length >= 5/);
  assert.match(envExample, /DATABASE_URL/);
  assert.match(envExample, /PM_ACCESS_CODE/);
  assert.doesNotMatch(packageJson, /vinext|wrangler|cloudflare/i);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
});

test("homepage shows the STORM GIFF splash once per session and honours reduced motion", async () => {
  const [page, landing, splash, styles] = await Promise.all([
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/landing-page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/site-splash.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
  ]);

  assert.match(page, /LandingPage/);
  assert.match(landing, /STORM<br \/>/);
  assert.match(landing, /<em>GIFF<\/em>/);
  assert.match(landing, /Open PM control room/);
  assert.doesNotMatch(landing, /Example live GIFF task board|Show open|Clear the loading bay/);
  assert.match(landing, /One shared view/);
  assert.match(landing, /SiteSplash/);
  assert.match(splash, /Site task control/);
  assert.match(splash, /data-testid="site-splash"/);
  assert.match(splash, /sessionStorage/);
  assert.match(splash, /prefers-reduced-motion: reduce/);
  assert.match(styles, /\.giff-site-splash/);
  assert.match(styles, /giff-splash-shell 1\.75s/);
  assert.match(styles, /\.landing-hero/);
  assert.match(styles, /prefers-reduced-motion/);
});
