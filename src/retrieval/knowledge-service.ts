import fs from "node:fs";
import path from "node:path";
import { canAccessDoc, NOT_FOUND_MESSAGE, teamsVisibleTo } from "../auth/acl.js";
import { audit } from "../audit/logger.js";
import { PATHS } from "../config.js";
import type {
  ChunkRecord,
  SearchHit,
  SourceSummary,
  Team,
} from "../types.js";
import { embedQuery } from "./embeddings.js";
import { rerankHits } from "./rerank.js";
import { hybridSearch } from "./vector.js";

// Fused candidates handed to the rerank stage; the top topK survive it.
const RERANK_POOL = 12;

export class KnowledgeService {
  private chunks: ChunkRecord[] = [];

  loadIndex(): void {
    if (!fs.existsSync(PATHS.index)) {
      this.chunks = [];
      return;
    }
    const raw = fs.readFileSync(PATHS.index, "utf8");
    this.chunks = JSON.parse(raw) as ChunkRecord[];
  }

  private visibleChunks(team: Team): ChunkRecord[] {
    const allowed = teamsVisibleTo(team);
    return this.chunks.filter((c) => allowed.includes(c.team));
  }

  async searchKnowledge(
    team: Team,
    keyId: string,
    query: string,
    topK = 8
  ): Promise<SearchHit[]> {
    const pool = this.visibleChunks(team);
    let hits: SearchHit[] = [];
    if (pool.length > 0) {
      const qEmb = await embedQuery(query);
      const candidates = hybridSearch(pool, qEmb, query, RERANK_POOL);
      hits = rerankHits(candidates, query).slice(0, topK);
    }
    const outcome =
      hits.length > 0 ? `hits:${hits.length}` : "not_found";
    audit({
      team,
      keyId,
      tool: "search_knowledge",
      query,
      outcome,
    });
    return hits;
  }

  async getDocumentSection(
    team: Team,
    keyId: string,
    docId: string,
    sectionSlug: string
  ): Promise<{ ok: true; hit: SearchHit } | { ok: false; message: string }> {
    const match = this.chunks.find(
      (c) =>
        c.doc_id === docId &&
        (c.sectionSlug === sectionSlug ||
          c.sectionSlug === sectionSlug.toLowerCase())
    );

    const deny = (): { ok: false; message: string } => {
      audit({
        team,
        keyId,
        tool: "get_document_section",
        query: `${docId}/${sectionSlug}`,
        outcome: "not_found",
      });
      return { ok: false, message: NOT_FOUND_MESSAGE };
    };

    if (!match) return deny();
    if (!canAccessDoc(team, match.team)) return deny();

    const hit: SearchHit = {
      doc_id: match.doc_id,
      title: match.title,
      section: match.section,
      sectionSlug: match.sectionSlug,
      text: match.text,
      score: 1,
    };
    audit({
      team,
      keyId,
      tool: "get_document_section",
      query: `${docId}/${sectionSlug}`,
      outcome: "ok",
    });
    return { ok: true, hit };
  }

  listSources(team: Team, keyId: string): SourceSummary[] {
    const allowed = teamsVisibleTo(team);
    const byDoc = new Map<string, SourceSummary>();
    for (const c of this.chunks) {
      if (!allowed.includes(c.team)) continue;
      const prev = byDoc.get(c.doc_id);
      if (!prev || c.version > prev.version) {
        byDoc.set(c.doc_id, {
          doc_id: c.doc_id,
          title: c.title,
          team: c.team,
          version: c.version,
          date: c.date,
        });
      }
    }
    const list = [...byDoc.values()].sort((a, b) =>
      a.title.localeCompare(b.title)
    );
    audit({
      team,
      keyId,
      tool: "list_sources",
      query: "",
      outcome: `count:${list.length}`,
    });
    return list;
  }

  persistChunks(chunks: ChunkRecord[]): void {
    const dir = path.dirname(PATHS.index);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(PATHS.index, JSON.stringify(chunks), "utf8");
    this.chunks = chunks;
  }
}

let singleton: KnowledgeService | null = null;

export function getKnowledgeService(): KnowledgeService {
  if (!singleton) {
    singleton = new KnowledgeService();
    singleton.loadIndex();
  }
  return singleton;
}