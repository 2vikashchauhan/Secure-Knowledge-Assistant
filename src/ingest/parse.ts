import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { CHUNK_LEVEL, PATHS } from "../config.js";
import type { DocFrontMatter, DocTeam } from "../types.js";

const SKIP_NAMES = new Set([
  "test_questions_all.md",
  "TEST_RUBRIC.md",
  "README.md",
]);

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

export interface RawSection {
  section: string;
  sectionSlug: string;
  text: string;
}

interface Subsection {
  name: string;
  text: string;
}

interface Group {
  name: string;
  intro: string;
  subs: Subsection[];
}

/**
 * Split a body on `##` headings. `###` subsections stay attached to their `##` section.
 * "section": one chunk per `##` section, including its subsections.
 * "subsection": one chunk per `###` subsection, labelled "## heading › ### heading".
 * A `##` section with no `###` subsections is always one chunk.
 */
export function splitSections(
  body: string,
  level: "section" | "subsection"
): RawSection[] {
  const groups: Group[] = [];
  for (const raw of body.split(/\n(?=##+ )/)) {
    const part = raw.trim();
    const h2 = part.match(/^## ([^\n]+)/);
    const h3 = part.match(/^### ([^\n]+)/);
    const current = groups[groups.length - 1];
    if (h2) {
      groups.push({
        name: h2[1].trim(),
        intro: part.slice(h2[0].length).trim(),
        subs: [],
      });
    } else if (h3 && current) {
      current.subs.push({ name: h3[1].trim(), text: part });
    } else if (part.startsWith("#### ") && current) {
      // Deeper headings belong to the subsection (or section) they sit under.
      const last = current.subs[current.subs.length - 1];
      if (last) last.text = `${last.text}\n\n${part}`;
      else current.intro = `${current.intro}\n\n${part}`.trim();
    }
  }

  const sections: RawSection[] = [];
  for (const g of groups) {
    if (level === "subsection" && g.subs.length > 0) {
      if (g.intro) {
        sections.push({
          section: g.name,
          sectionSlug: slugify(g.name),
          text: `## ${g.name}\n\n${g.intro}`,
        });
      }
      for (const s of g.subs) {
        const label = `${g.name} › ${s.name}`;
        sections.push({
          section: label,
          sectionSlug: slugify(label),
          text: `## ${g.name}\n\n${s.text}`,
        });
      }
      continue;
    }
    const text = [`## ${g.name}`, g.intro, ...g.subs.map((s) => s.text)]
      .filter(Boolean)
      .join("\n\n");
    sections.push({ section: g.name, sectionSlug: slugify(g.name), text });
  }
  return sections;
}

export function listDocumentFiles(): string[] {
  if (!fs.existsSync(PATHS.documents)) return [];
  return fs
    .readdirSync(PATHS.documents)
    .filter((f) => f.endsWith(".md") && !SKIP_NAMES.has(f))
    .map((f) => path.join(PATHS.documents, f));
}

export function parseFile(filePath: string): {
  meta: DocFrontMatter;
  sections: RawSection[];
} {
  const raw = fs.readFileSync(filePath, "utf8");
  const { data, content } = matter(raw);
  const meta: DocFrontMatter = {
    title: String(data.title ?? path.basename(filePath, ".md")),
    doc_id: String(data.doc_id),
    team: data.team as DocTeam,
    // YAML turns unquoted 2026-01-01 into a Date; keep metadata as YYYY-MM-DD.
    date:
      data.date instanceof Date
        ? data.date.toISOString().slice(0, 10)
        : String(data.date ?? ""),
    version: Number(data.version ?? 1),
  };
  return { meta, sections: splitSections(content, CHUNK_LEVEL) };
}

/** Keep only the latest version per doc_id. */
export function filterLatestVersions<
  T extends { meta: DocFrontMatter },
>(docs: T[]): T[] {
  const byId = new Map<string, T>();
  for (const d of docs) {
    const existing = byId.get(d.meta.doc_id);
    if (!existing || Number(d.meta.version) > Number(existing.meta.version)) {
      byId.set(d.meta.doc_id, d);
    }
  }
  return [...byId.values()];
}