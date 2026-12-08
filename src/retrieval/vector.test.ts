import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChunkRecord } from "../types.js";
import {
  bm25Scores,
  hybridSearch,
  reciprocalRankFusion,
  tokenize,
} from "./vector.js";

function chunk(
  id: string,
  text: string,
  embedding: number[],
  section = "Section"
): ChunkRecord {
  return {
    id,
    doc_id: `doc-${id}`,
    title: `Title ${id}`,
    team: "all",
    version: 1,
    date: "2026-01-01",
    section,
    sectionSlug: section.toLowerCase(),
    text,
    embedding,
  };
}

test("tokenize keeps error codes split on punctuation", () => {
  assert.deepEqual(tokenize("E-4012 reset"), ["e", "4012", "reset"]);
});

test("bm25 matches verb and noun forms (approve / approval)", () => {
  const chunks = [
    chunk("a", "Purchases from 1,000 to 10,000 USD need department head approval.", [1, 0]),
    chunk("b", "Leave policy for employees", [0, 1]),
  ];
  const scores = bm25Scores(chunks, "who must approve a purchase");
  assert.ok(scores[0] > 0);
  assert.equal(scores[1], 0);
});

test("bm25 ranks the chunk containing an exact error code first", () => {
  const chunks = [
    chunk("a", "SQS errors and retries overview", [1, 0]),
    chunk("b", "DeleteMessage fails with ReceiptHandleIsInvalid", [0, 1]),
    chunk("c", "Leave policy for employees", [1, 1]),
  ];
  const scores = bm25Scores(chunks, "ReceiptHandleIsInvalid");
  assert.ok(scores[1] > 0);
  assert.equal(scores[0], 0);
  assert.equal(scores[2], 0);
});

test("reciprocal rank fusion matches the worked example (B, A first)", () => {
  // BM25 order: A, C, B. Vector order: B, D, E, A.
  const fused = reciprocalRankFusion([
    ["A", "C", "B"],
    ["B", "D", "E", "A"],
  ]);
  assert.deepEqual(
    fused.slice(0, 2).map((f) => f.id),
    ["B", "A"]
  );
});

test("hybrid search returns exact-term matches alongside vector matches", () => {
  const chunks = [
    chunk("x", "general notes about queues", [1, 0]),
    chunk("y", "error E-4012 when resetting password", [0, 1]),
    chunk("z", "something in between", [0.6, 0.8]),
  ];
  const hits = hybridSearch(chunks, [1, 0], "E-4012", 2);
  const ids = hits.map((h) => h.title);
  assert.equal(hits.length, 2);
  assert.ok(ids.includes("Title y"), "keyword match should be kept");
  assert.ok(ids.includes("Title x"), "vector match should be kept");
});

test("hybrid search reports cosine similarity as score for threshold checks", () => {
  const chunks = [
    chunk("x", "alpha", [1, 0]),
    chunk("y", "beta", [0, 1]),
  ];
  const hits = hybridSearch(chunks, [1, 0], "alpha", 2);
  const x = hits.find((h) => h.title === "Title x");
  assert.ok(x);
  assert.ok(Math.abs(x.score - 1) < 1e-9);
});
