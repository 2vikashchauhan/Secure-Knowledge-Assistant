import type { SearchHit } from "../types.js";
import { tokenizeStemmed } from "./vector.js";

// Weight of query-term coverage against the fused rank from hybrid search.
const COVERAGE_WEIGHT = 0.7;

export const STOPWORDS = new Set([
  "the", "and", "for", "are", "what", "how", "does", "can", "who", "when",
  "with", "from", "that", "this", "have", "has", "all", "any", "not", "our",
  "your", "its", "tell", "about",
]);

/**
 * Lightweight rerank over the fused candidate pool: blends how many of the query's
 * meaningful terms an excerpt contains with its fused rank. A stand-in for a
 * cross-encoder, which is not available locally through Ollama.
 * Ties keep the original order.
 */
export function rerankHits(hits: SearchHit[], query: string): SearchHit[] {
  const terms = [...new Set(tokenizeStemmed(query))].filter(
    (t) => t.length >= 3 && !STOPWORDS.has(t)
  );
  const n = hits.length;

  return hits
    .map((hit, rank) => {
      const body = new Set(tokenizeStemmed(`${hit.section} ${hit.text}`));
      const coverage =
        terms.length === 0
          ? 0
          : terms.filter((t) => body.has(t)).length / terms.length;
      const rankScore = n > 1 ? 1 - rank / (n - 1) : 1;
      return {
        hit,
        key: COVERAGE_WEIGHT * coverage + (1 - COVERAGE_WEIGHT) * rankScore,
      };
    })
    .sort((a, b) => b.key - a.key)
    .map((x) => x.hit);
}
