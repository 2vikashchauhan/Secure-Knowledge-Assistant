# Secure Knowledge Assistant (LangChain + LangGraph)

TypeScript implementation: **RAG**, **MCP**, **LangGraph** agent, and **POST /ask** with server-side ACL.

## Stack

| Layer | Package |
|-------|---------|
| Agent | `@langchain/langgraph`, `@langchain/ollama` (`ChatOllama`) |
| Embeddings | LangChain `OllamaEmbeddings` (`nomic-embed-text`) |
| API | Fastify |
| MCP | `@modelcontextprotocol/sdk` |
| Ingest | `gray-matter` + `##` / `###` chunking |

## Setup

```bash
cd secure-knowledge-assistant
cp config/keys.yaml.example config/keys.yaml
# Replace each CHANGE_ME_* token in config/keys.yaml with a random value:
#   openssl rand -hex 24
cp .env.example .env
# Place 12 .md files in data/documents/

# Local models (no API key). Install Ollama from https://ollama.com, then:
ollama pull nomic-embed-text   # embeddings
ollama pull llama3.2           # chat / answers

npm install
npm run index    # builds data/index/chunks.json
npm run start:api
```

## POST /ask

```bash
curl -s -X POST http://localhost:8000/ask \
  -H "Authorization: Bearer <general token from config/keys.yaml>" \
  -H "Content-Type: application/json" \
  -d '{"question": "What are the office hours?"}'
```

## MCP (stdio)

```bash
SKA_API_KEY=<finance token from config/keys.yaml> npm run start:mcp
```

Tools: `search_knowledge`, `get_document_section`, `list_sources` — team is fixed from `SKA_API_KEY`, not from the user message.

## LangGraph flow

```mermaid
flowchart TD
  startNode([Question]) --> route[route]
  route -->|out of scope| refuse[refuse: I don't know]
  route -->|in scope| search[search, ACL filtered]
  search -->|no hits| refuse
  search --> grade[grade]
  grade -->|relevant| answer[answer with citations]
  grade -->|weak, first time| rewrite[rewrite query once]
  rewrite --> search
  grade -->|still weak| refuse
  answer -->|ungrounded| refuse
  answer --> doneNode([Reply])
  refuse --> doneNode
```

Code: `src/agent/graph.ts`. Access control runs inside `search`, in server code, not in the prompt.

## Docker

`config/keys.yaml` must exist before the first start (the compose file mounts it). Create the tokens as in Setup, then:

```bash
docker compose up --build -d
docker compose exec ollama ollama pull nomic-embed-text
docker compose exec ollama ollama pull llama3.2
docker compose exec api node dist/cli/index-documents.js
```

The production image has no `tsx`, so the index runs with `node dist/cli/index-documents.js`. Rebuild the index if you change `EMBEDDING_MODEL`. Ask:

```bash
curl -s -X POST http://localhost:8000/ask \
  -H "Authorization: Bearer <general token from config/keys.yaml>" \
  -H "Content-Type: application/json" \
  -d '{"question": "What are the office hours?"}'
```

## Docs

- [ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [EVALUATION_REPORT.md](docs/EVALUATION_REPORT.md)

## Project layout

```
src/
  agent/graph.ts          # LangGraph
  retrieval/              # embeddings, ACL-filtered hybrid search (BM25 + vector, RRF)
  ingest/                 # markdown parse + version filter
  api/server.ts           # POST /ask
  mcp/server.ts           # MCP tools
  auth/acl.ts             # team visibility
```