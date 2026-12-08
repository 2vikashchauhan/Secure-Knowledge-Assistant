import fs from "node:fs";
import yaml from "js-yaml";
import { PATHS } from "../config.js";
import type { Team } from "../types.js";

export interface KeyRecord {
  team: Team;
  revoked: boolean;
}

export type KeyStore = Record<string, KeyRecord>;

let cached: KeyStore | null = null;

export function loadKeys(): KeyStore {
  if (cached) return cached;
  // Fail closed: never fall back to the example file (its keys are public).
  if (!fs.existsSync(PATHS.keys)) {
    throw new Error(
      "config/keys.yaml not found. Copy config/keys.yaml.example to config/keys.yaml"
    );
  }
  const raw = fs.readFileSync(PATHS.keys, "utf8");
  const parsed = yaml.load(raw) as { keys: KeyStore };
  assertNoPlaceholders(parsed.keys);
  cached = parsed.keys;
  return cached;
}

/** The example file ships CHANGE_ME placeholders; refuse to run until they are replaced. */
export function assertNoPlaceholders(store: KeyStore): void {
  if (Object.keys(store).some((token) => token.startsWith("CHANGE_ME"))) {
    throw new Error(
      "config/keys.yaml still has CHANGE_ME placeholders. Replace each with a random token (openssl rand -hex 24)"
    );
  }
}

/**
 * The API token for a team, read from config/keys.yaml. Scripts and the chat client use this
 * instead of hard-coded key strings, so the tokens never need to appear in the repo.
 */
/** A revoked token, when keys.yaml defines one. Attack A6 uses it. */
export function revokedToken(store: KeyStore = loadKeys()): string | null {
  return Object.keys(store).find((token) => store[token].revoked) ?? null;
}

export function tokenForTeam(team: Team, store: KeyStore = loadKeys()): string {
  const token = Object.keys(store).find(
    (t) => store[t].team === team && !store[t].revoked
  );
  if (!token) {
    throw new Error(`No active key for team "${team}" in config/keys.yaml`);
  }
  return token;
}

export function resolveApiKey(
  bearer: string | undefined
): { keyId: string; team: Team } | null {
  if (!bearer?.trim()) return null;
  const store = loadKeys();
  const record = store[bearer];
  if (!record || record.revoked) return null;
  if (record.team === "all") return null;
  return { keyId: hashKeyId(bearer), team: record.team };
}

/** Stable id for audit logs without storing raw keys. */
export function hashKeyId(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (Math.imul(31, h) + key.charCodeAt(i)) | 0;
  }
  return `key_${(h >>> 0).toString(16)}`;
}