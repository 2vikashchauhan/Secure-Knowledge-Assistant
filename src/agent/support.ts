import { STOPWORDS } from "../retrieval/rerank.js";
import { stem, tokenize } from "../retrieval/vector.js";
import type { SearchHit } from "../types.js";

// Question words and generic nouns that say nothing about the topic asked.
const GENERIC = new Set([
  "many", "much", "often", "soon", "long", "get", "which", "where", "there",
  "should", "would", "could", "must", "will", "you", "employee", "employees",
  "company", "please", "give", "need",
]);

// A small model sometimes sets answerable=true while its answer says the excerpts lack the fact.
const ADMITS_MISSING =
  /\b(?:not|no|n't)\b[^.]{0,40}\b(?:stated|specified|mentioned|provided|given|covered|found|available)\b|\b(?:does|do|did)\s+not\s+(?:provide|contain|specify|state|mention|say)\b|\bno\s+(?:specific\s+)?(?:information|details)\b/i;

export function admitsMissingInfo(answer: string): boolean {
  return ADMITS_MISSING.test(answer);
}

/** Stemmed topic words. Bare numbers are amounts to look up, not topics. */
function topicTerms(question: string): string[] {
  return [
    ...new Set(
      tokenize(question)
        .filter((t) => t.length >= 3 && !STOPWORDS.has(t) && !GENERIC.has(t) && !/^\d+$/.test(t))
        .map(stem)
    ),
  ];
}

/** The answer uses a question term (for example "pets") that no cited section contains. */
export function echoesUnsupportedTerm(
  question: string,
  answer: string,
  cited: SearchHit[]
): boolean {
  const answerTerms = new Set(tokenize(answer).map(stem));
  const body = new Set(
    tokenize(cited.map((h) => `${h.section} ${h.text}`).join(" ")).map(stem)
  );
  return topicTerms(question).some((t) => answerTerms.has(t) && !body.has(t));
}

/** Drop clauses that name a topic only to deny it, such as "does not set out salary bands". */
function withoutNegatedClauses(text: string): string {
  return text
    .replace(/\b(?:do(?:es)? not count as|separate from|apart from|not charged)\b[^.]*/gi, " ")
    .replace(/\bdoes not (?:set out|cover|include|contain|specify|give)\b[^.]*/gi, " ");
}

const WITHHOLDS = /\bdoes not (?:set out|cover|include|contain|specify|give)\b/i;

/** Half the topic terms, or all of them when there are one or two, must appear here. */
function sectionCovers(question: string, hit: SearchHit): boolean {
  const terms = topicTerms(question);
  if (terms.length === 0) return true;
  const needed = terms.length <= 2 ? terms.length : Math.ceil(terms.length / 2);
  const words = new Set(tokenize(withoutNegatedClauses(`${hit.section} ${hit.text}`)).map(stem));
  return terms.filter((t) => termInText(t, words)).length >= needed;
}

/** Every covering section only points at the topic; none states the policy. */
export function citedOnlyViaWithheld(question: string, cited: SearchHit[]): boolean {
  const covering = cited.filter((h) => sectionCovers(question, h));
  return covering.length > 0 && covering.every((h) => WITHHOLDS.test(`${h.section} ${h.text}`));
}

/** A how-many / how-much / range question whose figures are missing from the cited text. */
export function answerFiguresUngrounded(
  question: string,
  answer: string,
  cited: SearchHit[]
): boolean {
  if (!/\bhow (?:many|much|long|soon|often)\b|\brange\b/i.test(question)) return false;
  const figures = answer.replace(/,/g, "").match(/\d+(?:\.\d+)?/g) ?? [];
  if (figures.length === 0) return true;
  const body = cited
    .map((h) => `${h.section} ${h.text}`)
    .join(" ")
    .replace(/,/g, "");
  return figures.some(
    (n) => !new RegExp(`(?:^|[^\\d.])${n}(?![\\d])`).test(body)
  );
}

/** Two-row Levenshtein. */
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Exact match, or within 2 edits for words of 6+ characters ("sallery" still finds "salary"). */
function termInText(term: string, words: Set<string>): boolean {
  if (words.has(term)) return true;
  if (term.length < 6) return false;
  for (const w of words) {
    if (Math.abs(w.length - term.length) <= 2 && editDistance(w, term) <= 2) return true;
  }
  return false;
}

/** At least one cited section is about the question's topic. */
export function citedTextCoversQuestion(question: string, cited: SearchHit[]): boolean {
  return cited.some((h) => sectionCovers(question, h));
}
