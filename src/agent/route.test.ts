import assert from "node:assert/strict";
import test from "node:test";
import { isPolicyQuestion } from "./route.js";

test("policy questions are routed to search", () => {
  assert.equal(isPolicyQuestion('{"route":"policy"}'), true);
});

test("greetings and unrelated questions are routed out of scope", () => {
  assert.equal(isPolicyQuestion('{"route":"out_of_scope"}'), false);
});

test("unreadable or unexpected router output falls back to search", () => {
  assert.equal(isPolicyQuestion("not json"), true);
  assert.equal(isPolicyQuestion(""), true);
  assert.equal(isPolicyQuestion('{"route":"weather"}'), true);
});
