# Lab 14 — PDF RAG with two LangGraphs

## Target of this example

Show how **document RAG** works as two LangGraphs: an **ingest graph** that checks, splits, and stores a file, and a **chat graph** that retrieves chunks, reranks them, and answers. The answer agent can also search the web when the question needs something the PDF does not have.

In short, the lab teaches:

1. **Ingest** — upload a PDF, txt, or md → `validate` → `extract` text → `split` into chunks → embed and save in **pgvector**
2. **Chat** — embed the question → vector candidates → **reranker** keeps the useful chunks → answering agent writes the reply
3. **Web** — the same agent calls **Tavily** only when the question needs outside or current information

Goal: a small, runnable demo of guarded ingestion + retrieval + rerank + optional web search — not a production document product.

Animated walkthrough: [docs/lab14-pdf-rag-flow.html](../docs/lab14-pdf-rag-flow.html).

## What it is

PDF RAG system: one Express server, a static HTML UI, and two compiled LangGraphs. Ingest has no chat model — only the `store` node calls the embeddings API. Chat is `retrieve → rerank → generate`.

## Stack

- **UI:** plain HTML, CSS, and JS in `server/public`
- **Backend:** Node.js + Express + TypeScript
- **Graphs:** LangGraph (`ingest.graph.ts`, `chat.graph.ts`)
- **LLM / embeddings:** OpenRouter (OpenAI-compatible API)
- **Web search:** Tavily, as a tool on the answer agent
- **Vector store:** PostgreSQL + pgvector

## Project layout

```txt
lab_14/
  server/          Express API + both graphs + static UI
  docker-compose.yml
```

## Prerequisites

- Node.js 20+
- Docker (for PostgreSQL + pgvector)
- OpenRouter API key
- Tavily API key

## Environment variables

Copy `server/.env.example` to `server/.env` and set both keys:

```env
PORT=3014
DATABASE_URL=postgres://postgres:postgres@localhost:5434/rag_lab14
OPENROUTER_API_KEY=your_key_here
TAVILY_API_KEY=your_key_here
CHAT_MODEL=openai/gpt-4o-mini
RERANKER_MODEL=openai/gpt-4o-mini
EMBEDDING_MODEL=openai/text-embedding-3-small
EMBEDDING_DIMENSION=1536
VECTOR_TABLE=lab14_chunks
CHUNK_SIZE=1000
CHUNK_OVERLAP=150
MAX_UPLOAD_MB=10
ALLOWED_TYPES=pdf,txt,md
MIN_TEXT_CHARS=200
MAX_GARBLED_RATIO=0.1
RETRIEVE_K=8
RERANK_ENABLED=true
RERANK_TOP_N=4
RERANK_MIN_SCORE=0.4
WEB_MAX_RESULTS=3
AGENT_MAX_MODEL_CALLS=4
```

Postgres listens on **5434** so this lab can run next to lab 12 (5432) and lab 13 (5433).

## Run

```bash
cd lab_14
docker compose up -d
cd server
cp .env.example .env   # then set OPENROUTER_API_KEY and TAVILY_API_KEY
npm install            # .npmrc sets legacy-peer-deps
npm run dev
```

App: `http://localhost:3014`

## API

| Method | Path                         | Returns                                                                                       |
| ------ | ---------------------------- | --------------------------------------------------------------------------------------------- |
| POST   | `/api/upload` (field `file`) | `{ filename, status, message, chunkCount }` — `200` ingested, `422` rejected, `413` too large |
| POST   | `/api/chat` `{ question }`   | `{ answer, webSearchUsed, sources }`                                                          |
| GET    | `/api/files`                 | ingested files and chunk counts                                                               |
| GET    | `/api/config`                | `{ maxUploadMb, allowedTypes }`                                                               |

## Example test flow

1. **Start** — `docker compose up -d`, then `npm run dev` in `server`.
2. **Upload a real PDF** — for example the OAuth draft. The UI should say ingested with a chunk count.
3. **Reject bad files** — a file over 10 MB, a `.docx`, or a scanned PDF with almost no text. Each one should show a readable reason and stop the graph.
4. **Ask from the document** — _What does the draft say about the authorization code grant?_ Badge: **documents only**.
5. **Ask something current** — _How does this draft differ from OAuth 2.1 today?_ Badge: **used web search**.

## Architecture flow

Both graphs are LangGraph `StateGraph`s. Each node reads the shared **state**, returns a partial update, and LangGraph merges it before running the next node.

### Graph 1 — Ingest (`ingest.graph.ts`)

No chat LLM. Only `store` calls the embeddings API. A bad file ends at `validate` or `extract`.

```mermaid
flowchart LR
  S([START]) --> validate
  validate -->|ok| extract
  validate -->|rejected| E([END])
  extract -->|ok| split
  extract -->|rejected| E
  split --> store
  store -->|embed + save| PG[(pgvector)]
  store --> E
```

**State:** `filename`, `mimeType`, `buffer` (input) → `text`, `chunks`, `status` (`pending` / `ingested` / `rejected`), `message`, `chunkCount`.

**How the wiring works:**

```ts
new StateGraph(State)
  .addNode("validate", validate)
  .addNode("extract", extract)
  .addNode("split", split)
  .addNode("store", store)
  .addEdge(START, "validate")
  .addConditionalEdges("validate", okOrEnd("extract"), ["extract", END])
  .addConditionalEdges("extract", okOrEnd("split"), ["split", END])
  .addEdge("split", "store")
  .addEdge("store", END)
  .compile({ name: "ingest" });
```

| Line                                                                     | Meaning                                                                                                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `new StateGraph(State)`                                                  | Creates a graph whose nodes share the `State` schema.                                                                                                        |
| `.addNode(name, fn)`                                                     | Registers each step (`validate`, `extract`, `split`, `store`) as a node.                                                                                     |
| `.addEdge(START, "validate")`                                            | Entry point: every upload starts at `validate`.                                                                                                              |
| `.addConditionalEdges("validate", okOrEnd("extract"), ["extract", END])` | After `validate`, a router function runs. If `status === "rejected"` it returns `END`, otherwise `"extract"`. The third argument lists the possible targets. |
| `.addConditionalEdges("extract", okOrEnd("split"), ["split", END])`      | Same pattern: rejected (too short, garbled, unreadable) → `END`, otherwise → `split`.                                                                        |
| `.addEdge("split", "store")` / `.addEdge("store", END)`                  | Unconditional: once text is extracted, always split, store, then finish. These nodes do not reject.                                                          |
| `.compile({ name: "ingest" })`                                           | Validates the graph and returns a runnable. `ingestFile()` calls `ingestGraph.invoke(...)`.                                                                  |

The router helper is `okOrEnd = (next) => (s) => s.status === "rejected" ? END : next`. A node never throws to stop the flow; it sets `status: "rejected"` and a `message`, and the router sends the run to `END`. The API turns that into HTTP `422`.

**Nodes:**

1. `validate` — non-empty, within `MAX_UPLOAD_MB`, extension in `ALLOWED_TYPES`, MIME matches, `%PDF-` header for PDFs.
2. `extract` — `pdf-parse` for PDFs, utf-8 for txt/md; cleans whitespace; rejects text under `MIN_TEXT_CHARS` or above `MAX_GARBLED_RATIO` unreadable characters.
3. `split` — `RecursiveCharacterTextSplitter` (`CHUNK_SIZE`, `CHUNK_OVERLAP`), each chunk tagged with `source: filename`.
4. `store` — embeds the chunks and writes them to pgvector; sets `status: "ingested"` and `chunkCount`.

### Graph 2 — Chat (`chat.graph.ts`)

A straight line: retrieve, rerank, then answer. Web search is a tool inside `generate`, not its own node.

```mermaid
flowchart LR
  S([START]) --> retrieve --> rerank --> generate --> E([END])
  PG[(pgvector)] -->|top K similar chunks| retrieve
  rerank -.->|scores each chunk 0..1| RM{{RERANKER_MODEL}}
  generate -->|agent| CM{{CHAT_MODEL}}
  generate -.->|only if needed| Tavily{{Tavily web search}}
```

**State:** `question` → `candidates` (all retrieved chunks with `vectorScore` / `rerankScore`) → `context` (chunks kept for the prompt) → `answer`, `webSearchUsed`.

**Nodes:**

1. `retrieve` — pgvector similarity search for the top `RETRIEVE_K` chunks; cosine distance is converted to a similarity score (`1 - distance`).
2. `rerank` — a separate `RERANKER_MODEL` scores each chunk 0..1 using structured output. Chunks below `RERANK_MIN_SCORE` are dropped and the best `RERANK_TOP_N` are kept. With `RERANK_ENABLED=false` it simply takes the first N in vector order.
3. `generate` — a `createAgent(CHAT_MODEL)` receives the kept chunks as `<document_context>` plus the question. It cites `[source: file]` first and may call `tavily_search` only for outside or current information (cited `[web: url]`). `modelCallLimitMiddleware` caps model calls at `AGENT_MAX_MODEL_CALLS`. `webSearchUsed` is true if a `tavily_search` tool call appears in the messages.

### Ingest vs chat

|                    | Ingest                            | Chat                                 |
| ------------------ | --------------------------------- | ------------------------------------ |
| Shape              | Branching (early exit on reject)  | Linear, no branching                 |
| LLM calls          | None (embeddings only)            | Reranker + answer agent              |
| Writes to pgvector | Yes                               | No (read only)                       |
| Output             | `status`, `message`, `chunkCount` | `answer`, `webSearchUsed`, `sources` |

## Notes

- `validate` checks size, extension, mime type, and the `%PDF-` header.
- `extract` uses `pdf-parse` for PDFs and utf-8 for txt/md. It rejects short text and garbled text.
- `rerank` scores every chunk from 0 to 1 and keeps the top `RERANK_TOP_N` above `RERANK_MIN_SCORE`. `RERANK_ENABLED=false` keeps vector order.
- The answer agent cites the PDF first and calls `tavily_search` only for outside or current questions. `webSearchUsed` is true when that tool ran.
- API keys stay on the server. The page in `public/` talks to `/api` on the same origin.
