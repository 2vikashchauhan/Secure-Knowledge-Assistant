import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, "..");

export const PATHS = {
  documents: path.join(ROOT, "data", "documents"),
  index: path.join(ROOT, "data", "index", "chunks.json"),
  keys: path.join(ROOT, "config", "keys.yaml"),
  auditLog: path.join(ROOT, "data", "audit.log"),
};

export function getEnv(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined) {
    throw new Error(`Missing required env: ${name}`);
  }
  return v;
}

export const CHUNK_LEVEL = (process.env.CHUNK_LEVEL ?? "subsection") as
  | "section"
  | "subsection";

// Local models via Ollama (https://ollama.com). No external API key needed.
export const OLLAMA_BASE_URL =
  process.env.OLLAMA_BASE_URL ?? "http://127.0.0.1:11434";
export const CHAT_MODEL = process.env.CHAT_MODEL ?? "llama3.2";
export const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL ?? "nomic-embed-text";