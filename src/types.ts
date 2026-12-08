export type Team = "hr" | "finance" | "general" | "all";

export type DocTeam = "hr" | "finance" | "all";

export interface DocFrontMatter {
  title: string;
  doc_id: string;
  team: DocTeam;
  date: string;
  version: number | string;
}

export interface ChunkRecord {
  id: string;
  doc_id: string;
  title: string;
  team: DocTeam;
  version: number;
  date: string;
  section: string;
  sectionSlug: string;
  text: string;
  embedding: number[];
}

export interface SearchHit {
  doc_id: string;
  title: string;
  section: string;
  sectionSlug: string;
  text: string;
  score: number;
}

export interface Citation {
  title: string;
  section: string;
  doc_id: string;
}

export interface AskResponse {
  answer: string;
  citations: Citation[];
  refusal: boolean;
}

export const REFUSAL_ANSWER = "I don't know";

export interface SourceSummary {
  doc_id: string;
  title: string;
  team: DocTeam;
  version: number;
  date: string;
}