import assert from "node:assert/strict";
import test from "node:test";
import { readParentMessage } from "../lib/storm-pm-message.ts";

const parent = {};
const origin = "https://pm.example.invalid";
const jobKey = "onrent:10";
const message = { source: parent, origin, data: { type: "storm-pm:can-leave", requestId: "request-1", jobKey } };
const read = event => readParentMessage(event, parent, origin, jobKey);

test("PM navigation checks are bound to the parent window, origin, job and request", () => {
  assert.deepEqual(read(message), { type: "storm-pm:can-leave", requestId: "request-1" });
  assert.equal(read({ ...message, source: {} }), null);
  assert.equal(read({ ...message, origin: "https://crew.example.invalid" }), null);
  assert.equal(read({ ...message, data: { ...message.data, jobKey: "onrent:11" } }), null);
  assert.equal(read({ ...message, data: { ...message.data, requestId: "" } }), null);
  assert.equal(read({ ...message, data: { ...message.data, type: "storm-giff:ready" } }), null);
});

test("a PM renewal can return an assertion or explicitly report no session", () => {
  const data = { ...message.data, type: "storm-pm:session" };
  assert.deepEqual(read({ ...message, data: { ...data, token: "sample" } }), { type: data.type, requestId: data.requestId, token: "sample" });
  assert.equal(read({ ...message, data }).token, undefined);
  assert.equal(read({ ...message, data: { ...data, token: 123 } }), null);
});
