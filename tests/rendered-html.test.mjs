import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("includes the finished Shiftline app shell and metadata", async () => {
  const [layout, board] = await Promise.all([
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/shift-board.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(layout, /Shiftline — One shift\. One team\. All done\./i);
  assert.match(layout, /og\.png/);
  assert.match(board, /SHIFTLINE/);
  assert.match(board, /New event/);
  assert.doesNotMatch(`${layout}\n${board}`, /codex-preview|react-loading-skeleton|Your site is taking shape/i);
});

test("uses shared storage and ships no starter preview", async () => {
  const [database, packageJson, schema, page, envExample] = await Promise.all([
    readFile(new URL("../db/index.ts", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../.env.example", import.meta.url), "utf8"),
  ]);

  assert.match(database, /DATABASE_URL/);
  assert.match(packageJson, /"@neondatabase\/serverless"/);
  assert.match(schema, /pgTable/);
  assert.match(schema, /events/);
  assert.match(schema, /jobs/);
  assert.match(page, /ShiftBoard/);
  assert.match(envExample, /DATABASE_URL/);
  assert.doesNotMatch(packageJson, /vinext|wrangler|cloudflare/i);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
});
