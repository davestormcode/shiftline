import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("includes the finished Shiftline app shell and metadata", async () => {
  const [layout, board] = await Promise.all([
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/shift-board.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(layout, /STORM Shiftline — Every job\. One live line\./i);
  assert.match(layout, /og\.png/);
  assert.match(board, /STORM/);
  assert.match(board, /SHIFTLINE/);
  assert.match(board, /New event/);
  assert.match(board, /Private event link/);
  assert.match(board, /Assigned to/);
  assert.match(board, /High priority/);
  assert.doesNotMatch(`${layout}\n${board}`, /codex-preview|react-loading-skeleton|Your site is taking shape/i);
});

test("uses event-scoped shared storage and ships no starter preview", async () => {
  const [database, packageJson, schema, page, eventPage, api, envExample] = await Promise.all([
    readFile(new URL("../db/index.ts", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/events/[eventId]/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/api/board/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../.env.example", import.meta.url), "utf8"),
  ]);

  assert.match(database, /DATABASE_URL/);
  assert.match(packageJson, /"@neondatabase\/serverless"/);
  assert.match(schema, /pgTable/);
  assert.match(schema, /events/);
  assert.match(schema, /jobs/);
  assert.match(schema, /priority/);
  assert.match(schema, /assignee/);
  assert.match(page, /ShiftBoard/);
  assert.match(eventPage, /eventId/);
  assert.match(api, /WHERE event_id = \$\{eventId\}/);
  assert.doesNotMatch(api, /SELECT id, name, created_at\s+FROM events\s+ORDER BY/i);
  assert.match(envExample, /DATABASE_URL/);
  assert.doesNotMatch(packageJson, /vinext|wrangler|cloudflare/i);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
});
