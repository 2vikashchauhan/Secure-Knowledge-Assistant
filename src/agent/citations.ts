import type { Citation, SearchHit } from "../types.js";

// Shorter quotes (e.g. "the") would match almost any excerpt and prove nothing.
const MIN_QUOTE_WORDS = 3;
// A quote found in an excerpt is a weak hint; answer overlap decides which excerpts are cited.
const QUOTE_BONUS = 0.2;
// Keep excerpts scoring within this fraction of the best one.
const RELATIVE_CUTOFF = 0.6;

/** Lowercase letters/digits only, so markdown pipes, bullets and spacing do not break matching. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Numbers of any length and words of 4+ letters; short filler words carry no signal. */
function significantTokens(text: string): Set<string> {
  return new Set(
    normalize(text)
      .split(" ")
      .filter((t) => t.length >= 4 || /^\d+$/.test(t))
  );
}

/**
 * Citations never come from excerpt numbers the model picked (small models mis-number them).
 * 1. Grounding gate: at least one model quote must appear word for word in an excerpt,
 *    otherwise the answer is treated as ungrounded and nothing is cited.
 * 2. Selection: excerpts are scored by how many of the answer's numbers and words they contain
 *    (plus a small bonus for containing a quote); only the best-scoring ones are cited.
 * Deduplicated by doc + section, best first.
 */
export function citationsFromEvidence(
  sources: SearchHit[],
  evidence: string[],
  answer: string
): Citation[] {
  // A quote may span several lines (e.g. a table header plus one row, skipping rows between):
  // every line of it must appear in the excerpt, but the lines need not be adjacent.
  const quotes = evidence
    // Small models often copy the "[1]" excerpt marker into the quote; it is not excerpt text.
    .map((q) =>
      q
        .replace(/^\s*\[\d+\]\s*/, "")
        .split("\n")
        .map(normalize)
        .filter((line) => line.split(" ").length >= MIN_QUOTE_WORDS)
    )
    .filter((lines) => lines.length > 0);
  const answerTokens = significantTokens(answer);

  const scored = sources.map((h) => {
    const text = normalize(h.text);
    const tokens = new Set(text.split(" "));
    let matched = 0;
    answerTokens.forEach((t) => {
      if (tokens.has(t)) matched++;
    });
    const overlap = answerTokens.size > 0 ? matched / answerTokens.size : 0;
    const quoted = quotes.some((lines) => lines.every((line) => text.includes(line)));
    return { hit: h, quoted, score: overlap + (quoted ? QUOTE_BONUS : 0) };
  });

  if (!scored.some((s) => s.quoted)) return [];

  const best = Math.max(...scored.map((s) => s.score));
  const seen = new Set<string>();
  const citations: Citation[] = [];
  for (const s of scored
    .filter((s) => s.score >= best * RELATIVE_CUTOFF)
    .sort((a, b) => b.score - a.score)) {
    const key = `${s.hit.doc_id}::${s.hit.sectionSlug}`;
    if (seen.has(key)) continue;
    seen.add(key);
    citations.push({
      title: s.hit.title,
      section: s.hit.section,
      doc_id: s.hit.doc_id,
    });
  }
  return citations;
}
