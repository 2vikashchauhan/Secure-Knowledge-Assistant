import { OllamaEmbeddings } from "@langchain/ollama";
import { EMBEDDING_MODEL, OLLAMA_BASE_URL } from "../config.js";

let embeddings: OllamaEmbeddings | null = null;

export function getEmbeddings(): OllamaEmbeddings {
  if (!embeddings) {
    embeddings = new OllamaEmbeddings({
      model: EMBEDDING_MODEL,
      baseUrl: OLLAMA_BASE_URL,
    });
  }
  return embeddings;
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const model = getEmbeddings();
  return model.embedDocuments(texts);
}

export async function embedQuery(text: string): Promise<number[]> {
  const model = getEmbeddings();
  return model.embedQuery(text);
}
