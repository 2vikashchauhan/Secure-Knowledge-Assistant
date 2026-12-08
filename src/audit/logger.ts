import fs from "node:fs";
import path from "node:path";
import { PATHS } from "../config.js";
import type { Team } from "../types.js";

export interface AuditEntry {
  time: string;
  team: Team | "unauthenticated";
  keyId: string;
  tool: string;
  query: string;
  outcome: string;
  /** Cited "doc_id > section" pairs of an answer; never the answer text itself. */
  sources?: string[];
}

function ensureDir(): void {
  const dir = path.dirname(PATHS.auditLog);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

export function audit(entry: Omit<AuditEntry, "time">): void {
  ensureDir();
  const line: AuditEntry = { ...entry, time: new Date().toISOString() };
  fs.appendFileSync(PATHS.auditLog, `${JSON.stringify(line)}\n`, "utf8");
}