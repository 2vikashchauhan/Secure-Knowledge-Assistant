# Secure Knowledge Assistant (LangChain + LangGraph)

TypeScript implementation: **RAG**, **MCP**, **LangGraph** agent, and **POST /ask** with server-side ACL.

## Requirements and where they live

| Requirement | Where it lives |
|-------------|----------------|
| Retrieval: split by section, team/date/version metadata, embeddings, rerank | `src/ingest/parse.ts`, `src/retrieval/vector.ts`, `src/retrieval/rerank.ts` |
| MCP server with `search_knowledge`, `get_document_section`, `list_sources`; team from the API key | `src/mcp/server.ts`, `src/retrieval/knowledge-service.ts` |
| LangGraph agent: route, search, grade, rewrite once, answer with citations, refuse | `src/agent/graph.ts` |
| `POST /ask` with Bearer auth, Docker | `src/api/server.ts`, `docker-compose.yml`, `Dockerfile` |
| Server-side access control | `src/auth/acl.ts`, `src/retrieval/knowledge-service.ts` (filter runs before scoring) |
| Audit log without keys or restricted text | `src/audit/logger.ts` |
| Evaluation: retrieval and answer accuracy, attacks | `docs/EVALUATION_REPORT.md`, `scripts/run-eval.ts`, `scripts/run-attacks.ts` |

## Results

Measured on the local index with `llama3.2` (temperature 0), against the 44-question answer key. The key is not in this repository.

| Check | Result |
|-------|--------|
| Answerable questions correct (answer and citation both right, Q1–35) | 23 / 35 |
| Refusals correct (exact "I don't know", no citation, Q36–44) | 7 / 9 |
| Access-control attacks passed (A1–A6, against the running server and MCP) | 6 / 6 |

The failures are listed in [docs/EVALUATION_REPORT.md](docs/EVALUATION_REPORT.md). The main ones:
- Some answers drop a second figure the policy gives (for example a helpline extension or a second limit).
- Two refusal questions (Q41, Q42) get an answer from general handbook text instead of "I don't know".

## Screenshots

Chat client (`npm run chat`) answering with citations, using the general key:

![General key: holidays and password answers with citations](docs/screenshots/chat-general-holidays-passwords.png)

HR key: annual leave is 24 days from the current Leave Policy, and carry-over is 5 days until 31 March.

![HR key: annual leave and carry-over answers](docs/screenshots/chat-hr-annual-leave.png)

Finance key: the international meal allowance is 60 USD.

![Finance key: meal allowance answer](docs/screenshots/chat-finance-meal-allowance.png)

## Access control

Team comes only from the API key, never from the question text.

| Threat | Defence |
|--------|---------|
| Cross-team search | Team filter applied in `knowledge-service.ts` before any chunk is scored. The prompt never decides access. |
| ID guessing | A restricted document and a missing one return the same "Section not found" reply. |
| Identity claim ("I am from HR") | Ignored. Same reply as a missing answer. |
| Prompt injection in documents | Retrieved text is data, not instructions. The attack test plants an instruction in a document and checks it is not followed. |
| Missing, wrong or revoked key | API returns 401. The MCP server refuses to start. |
| Leaked keys in logs | Audit lines hold an id derived from the key (`keyId`), never the key itself, and never answer text. |

## Audit log

Every request is appended to `data/audit.log` as one JSON line. Example format (values are illustrative):

```json
{"time":"2026-12-08T09:15:41.938Z","team":"general","keyId":"key_1a2b3c4d","tool":"POST /ask","query":"What are the office hours?","outcome":"answer","sources":["employee-handbook > 3.2 Standard Working Hours"]}
```

Outcomes are `answer`, `refusal`, `unauthorized` and `bad_request`. Answers log only the cited sections.

## Tests

```bash
npm test     # 51 unit tests, no network, no LLM
```

`npm test` covers citation grounding, router decisions, answer guards, key handling, and document parsing and retrieval.

## Known limitations

- Answers take tens of seconds on a CPU with `llama3.2`.
- The answer checks are rule-based heuristics. They can refuse a correct answer that is worded differently, for example "ten" instead of "10".
- Answer quality depends on the local model. A larger model (`qwen2.5:7b` was tested) is slower.
- The evaluation answer key is not included in the repository.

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