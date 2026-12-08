import assert from "node:assert/strict";
import test from "node:test";
import type { SearchHit } from "../types.js";
import { rerankHits } from "./rerank.js";

function hit(section: string, text: string, score = 0.5): SearchHit {
  return {
    doc_id: section,
    title: section,
    section,
    sectionSlug: section.toLowerCase(),
    text,
    score,
  };
}

test("an excerpt covering more query terms moves above a higher-fused-rank one", () => {
  const hits = [
    hit("Leave", "Casual leave is 12 days per year."),
    hit("Salary", "Team Lead band: min 950,000, max 1,500,000 per year."),
    hit("Holiday", "Public holidays are announced in January."),
  ];
  const ranked = rerankHits(hits, "team lead salary band max");
  assert.equal(ranked[0].section, "Salary");
});

test("stopwords do not affect ranking", () => {
  const hits = [
    hit("A", "The office opens at nine."),
    hit("B", "Leave policy for all staff."),
  ];
  // "what" and "the" must not make "A" win on coverage.
  const ranked = rerankHits(hits, "what is the leave policy");
  assert.equal(ranked[0].section, "B");
});

test("without meaningful query terms the fused order is kept", () => {
  const hits = [hit("First", "alpha"), hit("Second", "beta"), hit("Third", "gamma")];
  assert.deepEqual(
    rerankHits(hits, "what is it").map((h) => h.section),
    ["First", "Second", "Third"]
  );
});

test("scores are not changed, only order", () => {
  const hits = [hit("A", "unrelated text", 0.9), hit("B", "salary band", 0.1)];
  const ranked = rerankHits(hits, "salary band");
  assert.deepEqual(ranked.map((h) => h.score).sort(), [0.1, 0.9]);
});

test("empty input returns empty", () => {
  assert.deepEqual(rerankHits([], "anything"), []);
});
