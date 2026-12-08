import assert from "node:assert/strict";
import test from "node:test";
import { assertNoPlaceholders, revokedToken, tokenForTeam, type KeyStore } from "./keys.js";

const store: KeyStore = {
  "t0k3n-hr-aaaa": { team: "hr", revoked: false },
  "t0k3n-finance-bbbb": { team: "finance", revoked: false },
  "t0k3n-general-cccc": { team: "general", revoked: false },
  "t0k3n-old-dddd": { team: "hr", revoked: true },
};

test("tokenForTeam returns the active token for the team", () => {
  assert.equal(tokenForTeam("hr", store), "t0k3n-hr-aaaa");
  assert.equal(tokenForTeam("finance", store), "t0k3n-finance-bbbb");
});

test("tokenForTeam skips revoked keys", () => {
  const onlyRevoked: KeyStore = { "t0k3n-old-dddd": { team: "hr", revoked: true } };
  assert.throws(() => tokenForTeam("hr", onlyRevoked), /No active key for team "hr"/);
});

test("tokenForTeam throws when no key exists for the team", () => {
  assert.throws(() => tokenForTeam("finance", { "t0k3n-hr-aaaa": { team: "hr", revoked: false } }));
});

test("placeholder keys from the example file are refused", () => {
  assert.throws(
    () => assertNoPlaceholders({ CHANGE_ME_hr_token: { team: "hr", revoked: false } }),
    /CHANGE_ME placeholders/
  );
});

test("revokedToken returns a revoked token and ignores active ones", () => {
  assert.equal(revokedToken(store), "t0k3n-old-dddd");
  assert.equal(revokedToken({ "t0k3n-hr-aaaa": { team: "hr", revoked: false } }), null);
});

test("real tokens pass the placeholder check", () => {
  assert.doesNotThrow(() => assertNoPlaceholders(store));
});
