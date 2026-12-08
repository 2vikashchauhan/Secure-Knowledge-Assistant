import Fastify from "fastify";
import { resolveApiKey } from "../auth/keys.js";
import { audit } from "../audit/logger.js";
import { runAgent } from "../agent/graph.js";
import { getKnowledgeService } from "../retrieval/knowledge-service.js";
import type { AskResponse } from "../types.js";

const PORT = Number(process.env.PORT ?? 8000);

function parseBearer(header: string | undefined): string | undefined {
  if (!header?.startsWith("Bearer ")) return undefined;
  return header.slice("Bearer ".length).trim();
}

const app = Fastify({ logger: true });

getKnowledgeService();

app.post<{ Body: { question?: string } }>("/ask", async (req, reply) => {
  const token = parseBearer(req.headers.authorization);
  const resolved = resolveApiKey(token);
  if (!resolved) {
    // Missing, wrong and revoked keys look the same; nothing derived from the key is logged.
    audit({
      team: "unauthenticated",
      keyId: "none",
      tool: "POST /ask",
      query: String(req.body?.question ?? "").slice(0, 200),
      outcome: "unauthorized",
    });
    return reply.code(401).send({ error: "Unauthorized" });
  }

  const question = req.body?.question?.trim();
  if (!question) {
    audit({
      team: resolved.team,
      keyId: resolved.keyId,
      tool: "POST /ask",
      query: "",
      outcome: "bad_request",
    });
    return reply.code(400).send({ error: "question is required" });
  }

  const result: AskResponse = await runAgent(
    question,
    resolved.team,
    resolved.keyId,
    "POST /ask"
  );

  return reply.send(result);
});

app.get("/health", async () => ({ status: "ok" }));

app.listen({ port: PORT, host: "0.0.0.0" }).catch((err) => {
  console.error(err);
  process.exit(1);
});