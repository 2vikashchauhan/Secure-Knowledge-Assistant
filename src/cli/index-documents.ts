import { randomUUID } from "node:crypto";
import {
  filterLatestVersions,
  listDocumentFiles,
  parseFile,
  slugify,
} from "../ingest/parse.js";
import { embedTexts } from "../retrieval/embeddings.js";
import { getKnowledgeService } from "../retrieval/knowledge-service.js";
import type { ChunkRecord } from "../types.js";

async function main(): Promise<void> {
  const files = listDocumentFiles();
  if (files.length === 0) {
    console.error("No .md files in data/documents/");
    process.exit(1);
  }

  const parsed = files.map((f) => ({ ...parseFile(f), file: f }));
  const latest = filterLatestVersions(parsed);

  const toEmbed: { meta: (typeof parsed)[0]["meta"]; section: string; text: string }[] =
    [];
  for (const doc of latest) {
    for (const s of doc.sections) {
      toEmbed.push({
        meta: doc.meta,
        section: s.section,
        text: s.text,
      });
    }
  }

  console.log(`Embedding ${toEmbed.length} chunks from ${latest.length} documents...`);
  const vectors = await embedTexts(toEmbed.map((t) => t.text));

  const chunks: ChunkRecord[] = toEmbed.map((t, i) => ({
    id: randomUUID(),
    doc_id: t.meta.doc_id,
    title: t.meta.title,
    team: t.meta.team,
    version: Number(t.meta.version),
    date: t.meta.date,
    section: t.section,
    sectionSlug: slugify(t.section),
    text: t.text,
    embedding: vectors[i],
  }));

  getKnowledgeService().persistChunks(chunks);
  console.log(`Wrote index: ${chunks.length} chunks`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});