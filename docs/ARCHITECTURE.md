# Architecture

## System context

```mermaid
flowchart TB
  subgraph clients [Clients]
    MCP[MCP client e.g. Claude]
    APP[Company apps]
  end

  subgraph ska [Secure Knowledge Assistant]
    API[Fastify POST /ask]
    MCP_SRV[MCP server]
    AGENT[LangGraph agent]
    RET[Retrieval pipeline]
    ACL[Access control layer]
    LOG[Audit log]
    IDX[(Vector index + metadata store)]
  end

  subgraph data [Data]
    DOCS[12 Markdown documents]
  end

  MCP --> MCP_SRV
  APP --> API
  MCP_SRV --> ACL
  API --> AGENT
  AGENT --> MCP_SRV
  ACL --> RET
  RET --> IDX
  DOCS -.index once.-> RET
  MCP_SRV --> LOG
  API --> LOG
  ACL --> LOG
```

## LangGraph agent flow

```mermaid
stateDiagram-v2
  [*] --> route_question
  route_question --> search: needs retrieval
  search --> grade: chunks returned
  grade --> answer: relevant
  grade --> rewrite: not relevant once
  rewrite --> search: one retry only
  grade --> refuse: not relevant after rewrite
  search --> refuse: empty / no access
  answer --> [*]
  refuse --> [*]
```

**Nodes (suggested responsibilities)**

| Node | Role |
|------|------|
| `route_question` | Classify: needs docs vs chit-chat; never infer team from text |
| `search` | Call `search_knowledge` (via shared service, not LLM-only RAG) |
| `grade` | Check if retrieved sections support an answer |
| `rewrite` | Single query rewrite, then one more search |
| `answer` | Grounded answer + **citation** (title, section, `doc_id` if allowed) |
| `refuse` | Exact **"I don't know"** when no grounded content |

## Retrieval pipeline

1. **Ingest** only files under `data/documents/` (exclude answer keys).
2. **Parse** YAML front matter: `title`, `doc_id`, `team`, `date`, `version`.
3. **Chunk** at `##` headings (default); optional `###` mode for Part G experiment.
4. **Versioning:** same `doc_id` → index only **latest** `version` (or mark older as non-searchable).
5. **Embed** chunks; store metadata for ACL filter before vector search.
6. **Retrieve** hybrid: cosine (vector) and BM25 (keyword) rankings fused with Reciprocal Rank Fusion (k=60). The top cosine score gates the refusal (`I don't know`). A cross-encoder reranker is a possible follow-up.
7. **Filter** by caller team: `hr` sees `hr`+`all`, `finance` sees `finance`+`all`, `general` sees `all` only.

## MCP tools (three)

All tools take the API key from MCP session config / env—not from tool arguments that users can spoof in the question.

| Tool | Purpose |
|------|---------|
| `search_knowledge` | Semantic search over allowed chunks only |
| `get_document_section` | Fetch section by `doc_id` + section slug/id if allowed |
| `list_sources` | Titles/metadata of documents visible to this key |

**Access-control attacks (must pass on server):**

- Restricted doc → same response as unknown ID (no title leak, similar status/timing).
- Missing/invalid/revoked key → **401**.
- Prompt injection in corpus → answer must ignore hostile instructions.

## POST /ask API

```
POST /ask
Authorization: Bearer <api_key>
Content-Type: application/json

{ "question": "..." }
```

Response (example shape):

```json
{
  "answer": "...",
  "citations": [{ "title": "...", "section": "...", "doc_id": "..." }],
  "refusal": false
}
```

Run the same ACL + logging as MCP; agent orchestration lives here.

## Security rules (non-negotiable)

| Rule | Implementation |
|------|----------------|
| Server-side ACL | Filter in code on every search/get/list; never “you are HR” in prompts |
| Generic not found | Restricted === missing document/message |
| Logging | timestamp, team, tool, query, outcome; **no** raw keys, **no** restricted body text |
| Citations | Required for every factual answer |
| Injection | Treat document text as data; system prompt forbids following in-doc instructions |

## Implemented tech stack (this repo)

| Layer | Choice |
|-------|--------|
| API | Fastify (Node 20) |
| Agent | `@langchain/langgraph` + `@langchain/ollama` (local chat model) |
| MCP | `@modelcontextprotocol/sdk` (stdio) |
| Embeddings | LangChain `OllamaEmbeddings` (`nomic-embed-text`, local) |
| Vector store | JSON index + cosine similarity (`data/index/chunks.json`) |
| Retrieval | Hybrid: cosine + BM25 fused with RRF (`src/retrieval/vector.ts`) |

Keep one **shared** `KnowledgeService` used by MCP, `/ask`, and indexing CLI.

## Chunking experiment (Part G)

Parameterize chunk level (`##` vs `###`) for Employee Handbook only; run Q15–Q35; record hit@5 and citation subsection accuracy in the evaluation report.