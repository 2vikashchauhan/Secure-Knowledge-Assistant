import assert from "node:assert/strict";
import test from "node:test";
import type { SearchHit } from "../types.js";
import { citationsFromEvidence } from "./citations.js";

function hit(doc_id: string, title: string, section: string, text: string): SearchHit {
  return {
    doc_id,
    title,
    section,
    sectionSlug: section.toLowerCase().replace(/\W+/g, "-"),
    text,
    score: 0.5,
  };
}

const conduct = hit(
  "code-of-conduct",
  "Code of Conduct",
  "2. Professional Behavior",
  "Employees must:\n- Treat colleagues respectfully.\n- Communicate professionally."
);
const respect = hit(
  "code-of-conduct",
  "Code of Conduct",
  "3. Workplace Respect",
  "Harassment, discrimination, bullying, and intimidation are prohibited."
);
const purpose = hit(
  "hr-salary-bands",
  "Salary Bands",
  "1. Purpose",
  "This policy defines the salary bands used across the company for fair pay."
);
const salary = hit(
  "hr-salary-bands",
  "Salary Bands",
  "2. Salary Structure",
  "| Level | Title | Min | Max |\n|---|---|---|---|\n| L4 | Team Lead | 950,000 | 1,500,000 |"
);

test("citation follows the excerpt that contains the quote, not its position", () => {
  const citations = citationsFromEvidence(
    [conduct, salary],
    ["| L4 | Team Lead | 950,000 | 1,500,000 |"],
    "The Team Lead band is 950,000 to 1,500,000"
  );
  assert.deepEqual(citations, [
    { title: "Salary Bands", section: "2. Salary Structure", doc_id: "hr-salary-bands" },
  ]);
});

test("a loose quote from the wrong section does not hide the section holding the answer", () => {
  const citations = citationsFromEvidence(
    [purpose, salary],
    ["This policy defines the salary bands used across the company"],
    "950,000 - 1,500,000"
  );
  assert.deepEqual(
    citations.map((c) => c.section),
    ["2. Salary Structure"]
  );
});

test("irrelevant excerpts quoted as padding are not cited", () => {
  const citations = citationsFromEvidence(
    [conduct, respect],
    [
      "Treat colleagues respectfully",
      "Harassment discrimination bullying and intimidation are prohibited",
    ],
    "Employees must treat colleagues respectfully and communicate professionally"
  );
  assert.deepEqual(
    citations.map((c) => c.section),
    ["2. Professional Behavior"]
  );
});

test("quote matching ignores markdown pipes, bullets and case", () => {
  const citations = citationsFromEvidence(
    [conduct],
    ["treat colleagues respectfully"],
    "Treat colleagues respectfully"
  );
  assert.equal(citations.length, 1);
  assert.equal(citations[0].doc_id, "code-of-conduct");
});

test("an answer whose quotes appear in no excerpt is ungrounded: no citation", () => {
  assert.deepEqual(
    citationsFromEvidence(
      [conduct, salary],
      ["Team Lead salary is two million"],
      "Team Lead salary is two million"
    ),
    []
  );
});

test("too-short quotes are ignored", () => {
  assert.deepEqual(
    citationsFromEvidence([conduct, salary], ["Team", "the"], "Team Lead 950,000"),
    []
  );
});

test("same section is cited once", () => {
  const citations = citationsFromEvidence(
    [salary, salary],
    ["L4 Team Lead 950,000", "Team Lead 950,000 1,500,000"],
    "950,000 - 1,500,000"
  );
  assert.equal(citations.length, 1);
});

test("a multi-line quote may skip lines between the header and the row", () => {
  const bands = hit(
    "hr-salary-bands",
    "Salary Bands",
    "Band Structure",
    "| Band | Typical level | Annual base salary |\n| --- | --- | --- |\n| A | Associate | 40,000 to 60,000 |\n| C | Senior | 90,000 to 130,000 |"
  );
  const cites = citationsFromEvidence(
    [bands],
    ["| Band | Typical level | Annual base salary |\n| --- | --- | --- |\n| C | Senior | 90,000 to 130,000 |"],
    "90,000 to 130,000"
  );
  assert.equal(cites.length, 1);
});

test("a multi-line quote with one invented line is ungrounded", () => {
  assert.deepEqual(
    citationsFromEvidence(
      [salary],
      ["| L4 | Team Lead | 950,000 | 1,500,000 |\n| L9 | Director | 9,000,000 | 9,500,000 |"],
      "950,000 to 1,500,000"
    ),
    []
  );
});

test("a leading [n] excerpt marker in a quote does not break matching", () => {
  const cites = citationsFromEvidence(
    [conduct, respect],
    ["[2] Harassment, discrimination, bullying, and intimidation are prohibited."],
    "Harassment is prohibited"
  );
  assert.deepEqual(
    cites.map((c) => c.section),
    ["3. Workplace Respect"]
  );
});
