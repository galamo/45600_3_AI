# Lab 14 – PDF RAG with two LangGraphs, a reranker and web search

This lab implements the "Hard one" from `lab_09_c/Ex.md`. You upload a PDF, and an **ingest graph** validates, splits and stores it in pgvector. A **chat graph** then retrieves chunks, reranks them with a separate model, and answers. The answering agent can also search the web through Tavily when the question needs outside or current information.

It uses Node.js and TypeScript, with LangGraph and LangChain called directly. Every tunable is in `.env`.

## Graphs

**Ingest** (`server/src/ingest.graph.ts`) has no LLM calls. Only the `store` node calls the embeddings API.

```mermaid
flowchart LR
  S([START]) --> validate
  validate -->|ok| extract
  validate -->|rejected| E([END])
  extract -->|ok| split
  extract -->|rejected| E
  split --> store --> E
```

| Node | Does | Rejects when |
|---|---|---|
| validate | checks size, extension, mime type and the `%PDF-` header | empty, larger than `MAX_UPLOAD_MB`, type not in `ALLOWED_TYPES`, fake PDF |
| extract | runs `pdf-parse` (v2) for PDFs and reads utf-8 for txt/md | unreadable, fewer than `MIN_TEXT_CHARS` (scanned PDF?), garbled (more than `MAX_GARBLED_RATIO` bad chars) |
| split | `RecursiveCharacterTextSplitter(CHUNK_SIZE, CHUNK_OVERLAP)`, metadata `{ source }` | – |
| store | `PGVectorStore.addDocuments` | – |

**Chat** (`server/src/chat.graph.ts`)

```mermaid
flowchart LR
  S([START]) --> retrieve --> rerank --> generate --> E([END])
```

- `retrieve`: `similaritySearchWithScore(question, RETRIEVE_K)`. The cosine distance is converted to a similarity score.
- `rerank`: `RERANKER_MODEL` with `withStructuredOutput(zod)` scores every chunk from 0 to 1. It keeps the top `RERANK_TOP_N` chunks that score at least `RERANK_MIN_SCORE`. Setting `RERANK_ENABLED=false` keeps the vector order instead.
- `generate`: `createAgent(CHAT_MODEL, tools: [TavilySearch])`. It answers from the PDF context first and calls `tavily_search` only for questions that need outside or current information. The response reports `webSearchUsed`, and the UI shows it as a badge.

## Run

```bash
cd lab_14
docker compose up -d                 # pgvector on localhost:5434 (lab_12 uses 5432, lab_13 uses 5433)
cd server
cp .env.example .env                 # then set OPENROUTER_API_KEY and TAVILY_API_KEY
npm install                          # .npmrc sets legacy-peer-deps (needed for @langchain/community optional peers)
npm run dev                          # http://localhost:3014
```

## API

| Method | Path | Returns |
|---|---|---|
| POST | `/api/upload` (multipart, field `file`) | `{ filename, status: "ingested" \| "rejected", message, chunkCount }` (200 / 413 / 422) |
| POST | `/api/chat` `{ question }` | `{ answer, webSearchUsed, sources: [{ source, vectorScore, rerankScore, snippet }] }` |
| GET | `/api/files` | the ingested files with their chunk counts |
| GET | `/api/config` | `{ maxUploadMb, allowedTypes }` for the UI |

## Demo

1. Upload https://www.ietf.org/archive/id/draft-ietf-oauth-v2-31.pdf. It should show "ingested (N chunks)".
2. Upload a file larger than 10 MB, a `.docx`, and a scanned or empty PDF. Each one should show a readable rejection reason.
3. Ask *"What does the draft say about the authorization code grant?"*. The answer should have the **documents only** badge and list its sources.
4. Ask *"How does this draft differ from OAuth 2.1 today?"*. The answer should have the **used web search** badge.

## Out of scope

Auth, multi-user isolation, deleting documents, streaming, chat memory and tests.
