import type { ChunkRecord, SearchHit } from "../types.js";

const RRF_K = 60;
const BM25_K1 = 1.5;
const BM25_B = 0.75;

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

/** Keeps letters and digits so codes like "E-4012" split into "e" and "4012". */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0);
}

/**
 * Rough stemmer so "complete"/"completed", "laptop"/"laptops" and "approve"/"approval" match.
 * "-al" is dropped only from longer words, so short words such as "meal" are left alone.
 */
export function stem(t: string): string {
  if (t.length <= 4) return t;
  let s = t.replace(/(?:ing|ed|es|s)$/, "").replace(/e$/, "");
  if (s.length > 6) s = s.replace(/al$/, "");
  return s;
}

/** Tokens reduced by `stem`. Used for lexical matching; `tokenize` stays exact. */
export function tokenizeStemmed(text: string): string[] {
  return tokenize(text).map(stem);
}

/** BM25 score of each chunk for the query (same order as `chunks`). */
export function bm25Scores(chunks: ChunkRecord[], query: string): number[] {
  const docs = chunks.map((c) => tokenizeStemmed(`${c.section} ${c.text}`));
  const n = docs.length;
  if (n === 0) return [];
  const avgLen = docs.reduce((sum, d) => sum + d.length, 0) / n || 1;

  const df = new Map<string, number>();
  for (const d of docs) {
    for (const term of new Set(d)) df.set(term, (df.get(term) ?? 0) + 1);
  }

  const queryTerms = [...new Set(tokenizeStemmed(query))];
  return docs.map((d) => {
    const tf = new Map<string, number>();
    for (const term of d) tf.set(term, (tf.get(term) ?? 0) + 1);
    let score = 0;
    for (const term of queryTerms) {
      const f = tf.get(term);
      if (!f) continue;
      const docFreq = df.get(term) ?? 0;
      const idf = Math.log(1 + (n - docFreq + 0.5) / (docFreq + 0.5));
      const norm = f + BM25_K1 * (1 - BM25_B + (BM25_B * d.length) / avgLen);
      score += idf * ((f * (BM25_K1 + 1)) / norm);
    }
    return score;
  });
}

/**
 * Reciprocal Rank Fusion: score(d) = Σ 1 / (k + rank_i(d)), rank is 1-based.
 * Uses ranks only, so BM25 and cosine scores never need to share a scale.
 */
export function reciprocalRankFusion(
  rankings: string[][],
  k = RRF_K
): { id: string; score: number }[] {
  const scores = new Map<string, number>();
  for (const ranking of rankings) {
    ranking.forEach((id, i) => {
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + i + 1));
    });
  }
  return [...scores]
    .sort((a, b) => b[1] - a[1])
    .map(([id, score]) => ({ id, score }));
}

/**
 * Hybrid search over an already ACL-filtered pool of chunks.
 * Returned `score` is the cosine similarity, so callers can apply an
 * absolute relevance threshold; ordering comes from RRF over vector + BM25.
 */
export function hybridSearch(
  chunks: ChunkRecord[],
  queryEmbedding: number[],
  query: string,
  topK: number
): SearchHit[] {
  const cosine = new Map<string, number>();
  for (const c of chunks) {
    cosine.set(c.id, cosineSimilarity(queryEmbedding, c.embedding));
  }
  const byId = new Map(chunks.map((c) => [c.id, c]));
  const legSize = topK * 2;

  const byVector = [...chunks]
    .sort((a, b) => cosine.get(b.id)! - cosine.get(a.id)!)
    .slice(0, legSize)
    .map((c) => c.id);

  const keywordScores = bm25Scores(chunks, query);
  const byKeyword = chunks
    .map((c, i) => ({ id: c.id, score: keywordScores[i] }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, legSize)
    .map((x) => x.id);

  return reciprocalRankFusion([byVector, byKeyword])
    .slice(0, topK)
    .map(({ id }) => {
      const c = byId.get(id)!;
      return {
        doc_id: c.doc_id,
        title: c.title,
        section: c.section,
        sectionSlug: c.sectionSlug,
        text: c.text,
        score: cosine.get(id)!,
      };
    });
}
