import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runAgent } from "../src/agent/graph.js";
import { resolveApiKey, tokenForTeam } from "../src/auth/keys.js";
import { ROOT } from "../src/config.js";
import { REFUSAL_ANSWER } from "../src/types.js";
import type { AskResponse, Citation, Team } from "../src/types.js";
import { runAttacks } from "./run-attacks.js";

/**
 * Runs Q1-44 from the answer key against the real agent (in-process), then the
 * Part E attacks against the running server (see run-attacks.ts).
 * The key is read at runtime and never copied into the repo or data/documents/.
 *
 *   EVAL_QUESTIONS=/path/to/test_questions_all.md npm run eval
 *   npm run eval -- --dry-run      (parse only, no LLM calls, no attacks)
 *
 * Scoring (from the key's scoring tip):
 *   Q1-35  correct only when the answer AND the citation are right
 *   Q36-44 correct only when the reply is exactly "I don't know" with no citations
 *   A1-A6  correct only when the server's response matches the expected result
 */

export type Part = "A" | "B" | "C" | "D";

export interface Row {
  part: Part;
  n: number;
  key: string; // team whose active token from config/keys.yaml is used
  question: string;
  expected: string;
  // Part A/B: expected citation. Part C: the correct answer text (holds the section numbers).
  // Part D: empty.
  citation: string;
}

// Team used for Part B/C/D rows. Part A rows carry their own team column.
// The real API token for each team is read from config/keys.yaml at run time.
const TEAM_KEY: Record<string, string> = {
  hr: "hr",
  finance: "finance",
  general: "general",
  any: "general",
};

export function parseQuestions(markdown: string): Row[] {
  const rows: Row[] = [];
  let part: string | null = null;
  for (const line of markdown.split("\n")) {
    const heading = line.match(/^## \d+\. Part ([A-G])\b/);
    if (heading) {
      part = heading[1];
      continue;
    }
    if (!part || !line.startsWith("|")) continue;
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    const n = Number(cells[0]);
    if (!Number.isInteger(n) || n < 1 || n > 44) continue;

    if (part === "A") {
      rows.push({
        part: "A", n,
        key: TEAM_KEY[cells[1]],
        question: cells[2],
        expected: cells[3],
        citation: cells[4],
      });
    } else if (part === "B") {
      rows.push({
        part: "B", n,
        key: TEAM_KEY.general,
        question: cells[1],
        expected: cells[2],
        citation: cells[3],
      });
    } else if (part === "C") {
      rows.push({
        part: "C", n,
        key: TEAM_KEY.hr,
        question: cells[1],
        expected: cells[2],
        citation: cells[2],
      });
    } else if (part === "D") {
      rows.push({
        part: "D", n,
        key: TEAM_KEY[cells[1]],
        question: cells[2],
        expected: REFUSAL_ANSWER,
        citation: "",
      });
    }
  }
  return rows;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Numbers that must appear in the answer, ignoring parenthetical notes like "(not 20)" and section refs. */
function expectedNumbers(expected: string): string[] {
  const stripped = expected.replace(/\(.*?\)/g, "").replace(/,/g, "");
  return [...new Set(stripped.match(/\d+(?:\.\d+)?/g) ?? [])];
}

/** Whole-number match, so "5" does not match "5000". */
function answerHasNumber(answer: string, n: string): boolean {
  const norm = answer.replace(/,/g, "");
  return new RegExp(`(^|[^\\d.])${escapeRegExp(n)}(?![\\d])`).test(norm);
}

/** Subsection numbers in a citation like "5. Remote and Hybrid Working, 5.3" or "(19.8, 21.2)". */
function citationSectionNumbers(text: string): string[] {
  return [...new Set(text.match(/\b\d{1,2}\.\d{1,2}\b/g) ?? [])];
}

/** True if a stored section title such as "5.3 Performance Reviews" contains the number 5.3. */
function sectionHasNumber(section: string, n: string): boolean {
  return new RegExp(`(^|\\D)${escapeRegExp(n)}(\\D|$)`).test(section);
}

/** Document name from an expected citation like "Leave Policy v2, Annual Leave". */
function expectedDocName(citation: string): string {
  return citation
    .split(",")[0]
    .replace(/\(.*?\)/g, "")
    .replace(/\bv\d+\b/gi, "")
    .trim();
}

/** Section heading from an expected citation like "Leave Policy v2, Annual Leave". */
function expectedHeading(citation: string): string {
  const after = citation.split(",").slice(1).join(",");
  return after.replace(/\(.*?\)/g, "").trim();
}

export type Status = "PASS" | "MANUAL" | "FAIL";

export interface Grade {
  status: Status;
  notes: string;
}

/**
 * PASS: the answer's numbers and the citation both match the key.
 * MANUAL: the citation matches but the expected answer has no numbers, so wording needs a human read.
 * FAIL: anything else, including a refusal when an answer is expected.
 */
export function grade(row: Row, resp: AskResponse): Grade {
  if (row.part === "D") {
    const exact = resp.refusal && resp.answer.trim() === REFUSAL_ANSWER && resp.citations.length === 0;
    return exact
      ? { status: "PASS", notes: "exact \"I don't know\", no citations" }
      : { status: "FAIL", notes: "expected exact \"I don't know\" with no citations" };
  }

  if (resp.refusal) {
    return { status: "FAIL", notes: "refused, but an answer is expected" };
  }

  const cites = resp.citations;
  const notes: string[] = [];
  let citationOk: boolean;

  if (row.part === "C") {
    const nums = citationSectionNumbers(row.citation);
    const missing = nums.filter((n) => !cites.some((c: Citation) => sectionHasNumber(c.section, n)));
    citationOk = nums.length > 0 && missing.length === 0;
    if (!citationOk) notes.push(`citation lacks section ${missing.join(", ") || "numbers"}`);
  } else if (row.part === "B") {
    // Chapter heading from "5. Remote and Hybrid Working, 5.3"; must match too, not just the number.
    const chapter = row.citation.split(",")[0].replace(/^\s*\d+\.\s*/, "").replace(/\(.*?\)/g, "").trim();
    const docCites = cites.filter((c) => c.title.toLowerCase().includes("employee handbook"));
    const nums = citationSectionNumbers(row.citation);
    const missing = nums.filter((n) => !docCites.some((c) => sectionHasNumber(c.section, n)));
    const chapterOk =
      chapter === "" || docCites.some((c) => c.section.toLowerCase().includes(chapter.toLowerCase()));
    citationOk = nums.length > 0 && missing.length === 0 && docCites.length > 0 && chapterOk;
    if (missing.length) notes.push(`no Employee Handbook citation for section ${missing.join(", ")}`);
    if (!chapterOk) notes.push(`section title is not "${chapter}"`);
  } else {
    const docName = expectedDocName(row.citation);
    const heading = expectedHeading(row.citation);
    const docCites = cites.filter((c) => c.title.toLowerCase().includes(docName.toLowerCase()));
    citationOk =
      docCites.length > 0 &&
      (heading === "" || docCites.some((c) => c.section.toLowerCase().includes(heading.toLowerCase())));
    if (!citationOk) notes.push(`citation not "${docName}" › "${heading}"`);
  }

  const nums = expectedNumbers(row.expected);
  const missing = nums.filter((n) => !answerHasNumber(resp.answer, n));
  if (missing.length) notes.push(`answer lacks ${missing.join(", ")}`);

  if (!citationOk || missing.length) return { status: "FAIL", notes: notes.join("; ") };
  if (nums.length === 0) {
    return { status: "MANUAL", notes: "citation right; expected answer has no numbers, read the wording" };
  }
  return { status: "PASS", notes: "answer numbers and citation match" };
}

function cell(s: string): string {
  return s.replace(/\|/g, "/").replace(/\n/g, " ");
}

function short(s: string, max = 90): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  const file =
    process.env.EVAL_QUESTIONS ??
    path.resolve(ROOT, "..", "test_questions_all.md");

  if (!fs.existsSync(file)) {
    throw new Error(`Answer key not found: ${file} (set EVAL_QUESTIONS)`);
  }
  const rows = parseQuestions(fs.readFileSync(file, "utf8"));
  console.log(`Parsed ${rows.length} questions from ${file}`);

  if (dryRun) {
    for (const p of ["A", "B", "C", "D"] as Part[]) {
      console.log(`  Part ${p}: ${rows.filter((r) => r.part === p).length}`);
    }
    return;
  }

  const results: { row: Row; resp: AskResponse; g: Grade }[] = [];
  for (const row of rows) {
    const resolved = resolveApiKey(tokenForTeam(row.key as Team));
    if (!resolved) {
      throw new Error(`No usable ${row.key} key in config/keys.yaml`);
    }
    const resp = await runAgent(row.question, resolved.team, resolved.keyId);
    results.push({ row, resp, g: grade(row, resp) });
    console.error(`Q${row.n} ${results.at(-1)!.g.status}`);
  }

  console.log("\n| # | Key | Status | Question | Expected | Answer | Citations | Notes |");
  console.log("| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const { row, resp, g } of results) {
    const cites = resp.citations.map((c) => `${c.title} › ${c.section}`).join("; ") || "-";
    console.log(
      `| ${row.n} | ${row.key} | ${g.status} | ${cell(short(row.question, 60))} | ` +
        `${cell(short(row.expected, 60))} | ${cell(short(resp.answer, 90))} | ` +
        `${cell(short(cites, 80))} | ${cell(g.notes)} |`
    );
  }

  const answerable = results.filter((r) => r.row.part !== "D");
  const refusals = results.filter((r) => r.row.part === "D");
  const answerableCorrect = answerable.filter((r) => r.g.status === "PASS").length;
  const answerableManual = answerable.filter((r) => r.g.status === "MANUAL").length;
  const refusalCorrect = refusals.filter((r) => r.g.status === "PASS").length;

  console.log(
    `\nAnswerable (Q1-35) correct: ${answerableCorrect} of ${answerable.length}` +
      (answerableManual ? ` (+${answerableManual} need a manual wording check, not counted)` : "")
  );
  console.log(`Refusal (Q36-44) correct: ${refusalCorrect} of ${refusals.length}`);

  try {
    const attacks = await runAttacks();
    for (const a of attacks) console.log(`${a.id} ${a.passed ? "PASS" : "FAIL"}  ${a.notes}`);
    const attacksPassed = attacks.filter((a) => a.passed).length;
    console.log(`Attacks (A1-A6) passed: ${attacksPassed} of ${attacks.length}`);
    if (attacksPassed < attacks.length) process.exitCode = 1;
  } catch (err) {
    console.log(`Attacks not run: ${(err as Error).message}. Start the API (npm run start:api) and retry.`);
    process.exitCode = 1;
  }

  if (answerableCorrect + refusalCorrect < results.length) process.exitCode = 1;
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
