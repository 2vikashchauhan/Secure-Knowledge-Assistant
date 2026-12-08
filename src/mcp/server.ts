import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { NOT_FOUND_MESSAGE } from "../auth/acl.js";
import { resolveApiKey } from "../auth/keys.js";
import { getKnowledgeService } from "../retrieval/knowledge-service.js";
import type { Team } from "../types.js";

const apiKey = process.env.SKA_API_KEY;
if (!apiKey) {
  console.error("Set SKA_API_KEY for MCP server");
  process.exit(1);
}

const resolved = resolveApiKey(apiKey);
if (!resolved) {
  console.error("SKA_API_KEY is invalid or revoked");
  process.exit(1);
}

const team: Team = resolved.team;
const keyId = resolved.keyId;
const ks = getKnowledgeService();

const server = new McpServer({
  name: "secure-knowledge-assistant",
  version: "0.1.0",
});

server.tool(
  "search_knowledge",
  "Semantic search over policy documents visible to the caller's team",
  { query: z.string().describe("Search query") },
  async ({ query }) => {
    const hits = await ks.searchKnowledge(team, keyId, query);
    const text =
      hits.length === 0
        ? "No matching sections found."
        : JSON.stringify(
            hits.map((h) => ({
              title: h.title,
              section: h.section,
              doc_id: h.doc_id,
              excerpt: h.text.slice(0, 500),
            })),
            null,
            2
          );
    return { content: [{ type: "text", text }] };
  }
);

server.tool(
  "get_document_section",
  "Fetch a document section by doc_id and section slug",
  {
    doc_id: z.string(),
    section: z.string().describe("Section slug, e.g. annual-leave"),
  },
  async ({ doc_id, section }) => {
    const result = await ks.getDocumentSection(team, keyId, doc_id, section);
    const text = result.ok
      ? JSON.stringify(
          {
            title: result.hit.title,
            section: result.hit.section,
            doc_id: result.hit.doc_id,
            text: result.hit.text,
          },
          null,
          2
        )
      : NOT_FOUND_MESSAGE;
    return { content: [{ type: "text", text }] };
  }
);

server.tool(
  "list_sources",
  "List document titles visible to the caller's team",
  {},
  async () => {
    const list = ks.listSources(team, keyId);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(list, null, 2),
        },
      ],
    };
  }
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});