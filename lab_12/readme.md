# Lab 12 — RAG Image Search

## Target of this example

Show how **visual RAG** works end to end: turn images into searchable text with a vision agent, store embeddings in **pgvector**, retrieve by keyword similarity, then improve ranking with an **LLM reranker**.

In short, the lab teaches:

1. **Index** — upload an image → vision `createAgent` extracts title, objects, tags, keywords → embed `indexedText` → save in Postgres + PGVector
2. **Search** — embed the query → vector similarity candidates → **reranker agent** scores relevance and drops weak matches
3. **UI** — upload + search in React; results show vector score, rerank score, and a short reason

Goal: a small, runnable demo of multimodal indexing + retrieval + LLM re-ranking — not a production image product.

## What it is

Visual RAG system: upload an image, index it with a LangChain vision agent, store embeddings in PostgreSQL + PGVector, then search by keywords with vector retrieval and an LLM reranker.

## Stack

- **Frontend:** React + TypeScript (Vite)
- **Backend:** Node.js + Express + TypeScript
- **Agents:** LangChain `createAgent` (indexing + reranking)
- **LLM / embeddings:** OpenRouter (OpenAI-compatible API)
- **Vector store:** PostgreSQL + pgvector

## Project layout

```txt
lab_12/
  client/          React UI
  server/          Express API + agents + PGVector
  docker-compose.yml
```

## Prerequisites

- Node.js 20+
- Docker (for PostgreSQL + pgvector)
- OpenRouter API key

## Environment variables

Copy `server/.env.example` to `server/.env` and set your key:

```env
PORT=3001
DATABASE_URL=postgres://postgres:postgres@localhost:5432/image_rag
OPENROUTER_API_KEY=your_key_here
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
OPENROUTER_VISION_MODEL=openai/gpt-4o-mini
OPENROUTER_RERANKER_MODEL=openai/gpt-4o-mini
EMBEDDING_MODEL=text-embedding-3-small
EMBEDDING_DIMENSION=1536
UPLOAD_DIR=uploads
MAX_UPLOAD_MB=10
```

If you change the embedding model, update `EMBEDDING_DIMENSION` and the `vector(N)` column in the migration.

## Database setup

Start PostgreSQL with pgvector:

```bash
cd lab_12
docker compose up -d
```

Run the migration:

```bash
cd server
npm install
npm run migrate
```

Or manually:

```bash
psql postgres://postgres:postgres@localhost:5432/image_rag -f src/db/migrations/001_create_image_rag_tables.sql
```

## Run backend

```bash
cd lab_12/server
cp .env.example .env   # if not done yet
npm install
npm run dev
```

Server: `http://localhost:3001`

## Run frontend

```bash
cd lab_12/client
npm install
npm run dev
```

UI: `http://localhost:5173` (proxies `/api` and `/uploads` to the backend)

## API

### Upload

```http
POST /api/images/upload
Content-Type: multipart/form-data
field: image
```

### Search

```http
GET /api/images/search?q=red+car
```

## Example test flow

1. **Start services**
   ```bash
    cd lab_12 && docker compose up -d
    cd server && npm run migrate && npm run dev
    cd ../client && npm run dev
   ```
2. **Upload an image** — open the UI, drag/drop or pick an image (e.g. a photo with a red car), click **Upload & index**.
3. **Verify DB row**
   ```bash
    psql postgres://postgres:postgres@localhost:5432/image_rag -c \
      "SELECT id, title, left(indexed_text, 80) AS indexed_preview FROM image_documents;"
   ```
4. **Search** — in the UI, search for `red car` (or keywords matching your image).
5. **Verify reranked result** — the card should show vector similarity, reranker relevance score, and a short explanation.

## Architecture flow

```mermaid
flowchart LR
  UI[React UI] -->|upload| API[Express API]
  API --> Storage[Local uploads/]
  API --> IndexAgent[Vision indexing agent]
  IndexAgent --> Embed[Embedding service]
  Embed --> PG[(PGVector)]
  UI -->|search q| API
  API --> Embed
  API --> PG
  API --> Rerank[Reranker agent]
  Rerank --> UI
```

## Vector search query (cosine similarity)

The retrieval step lives in `server/src/services/pgvector.service.ts` (`searchByEmbedding`):

```sql
SELECT
  id, image_url, title, description, tags, objects,
  extracted_text, indexed_text, metadata,
  1 - (embedding <=> $1::vector) AS similarity
FROM image_documents
WHERE embedding IS NOT NULL
  AND 1 - (embedding <=> $1::vector) >= $3
ORDER BY embedding <=> $1::vector
LIMIT $2
```

### Parameters

| Param | Meaning | Default |
| ----- | ------- | ------- |
| `$1` | The **query embedding** (the user's search text turned into a vector, e.g. 1536 numbers) | — |
| `$2` | `limit` — max candidates to return | `20` |
| `$3` | `minSimilarity` — minimum score to keep a row | `0.2` |

### Line by line

- `embedding <=> $1::vector` — pgvector's **cosine distance** operator. It compares the stored image vector with the query vector. `0` = same direction (very similar), `2` = opposite.
- `1 - (embedding <=> $1::vector) AS similarity` — converts distance into a **similarity score** that is easier to read: closer to `1` = more similar. This is the "vector score" shown in the UI.
- `WHERE embedding IS NOT NULL` — skip rows that were never embedded.
- `AND 1 - (...) >= $3` — drop weak matches below the threshold, so unrelated images don't reach the reranker.
- `ORDER BY embedding <=> $1::vector` — sort by distance ascending (best match first). Ordering by the raw distance (not the computed similarity) lets pgvector use the **IVFFlat index** (`vector_cosine_ops`) created in the migration.
- `LIMIT $2` — keep only the top-N candidates for the reranker.

### How cosine similarity works

An embedding model turns text into a point/arrow in a high-dimensional space. Texts with similar **meaning** end up pointing in a similar direction. Cosine similarity measures the **angle** between two vectors, not their length:

```txt
                 A · B             Σ (Aᵢ × Bᵢ)
cos(θ) = ───────────────── = ─────────────────────
           ‖A‖ × ‖B‖        √ΣAᵢ² × √ΣBᵢ²

cosine distance   = 1 − cos(θ)     (pgvector  <=>)
cosine similarity = 1 − distance   (our  similarity)
```

| Angle between vectors | cos(θ) / similarity | Meaning |
| --------------------- | ------------------- | ------- |
| 0° (same direction) | ~1.0 | Almost identical meaning |
| ~45°–60° | ~0.5–0.7 | Related |
| 90° (perpendicular) | ~0 | Unrelated |

Tiny example in 2D:

```txt
query  "red car"      → [0.9, 0.1]
image A "red sports car" → [0.8, 0.2]   → small angle  → similarity ≈ 0.99  ✅
image B "green forest"   → [0.1, 0.9]   → large angle  → similarity ≈ 0.22  ❌
```

Why angle and not length (Euclidean distance)? Vector length can vary with text length or wording, while the **direction** carries the meaning. Cosine ignores magnitude, so a short query like `red car` can still match a long `indexedText` description.

### Why we need it in RAG

RAG = **Retrieve** relevant data → **Augment** the next step with it → **Generate / decide**. Cosine similarity powers the *retrieve* step:

1. **Search by meaning, not exact words** — the query `automobile` finds an image indexed as `red car`; plain `LIKE '%car%'` SQL would not.
2. **Fast narrowing** — the DB cannot send every image to an LLM (slow, expensive). Vector search cuts thousands of rows down to the top ~20 candidates in milliseconds.
3. **Ranked results** — the similarity score gives an ordering and a cutoff (`minSimilarity`) to remove noise.
4. **Feeds the reranker** — the LLM reranker only sees these candidates and re-scores them with deeper reasoning. Cosine search = *fast and broad*, reranker = *slow and precise*.

```mermaid
flowchart LR
  Q[Search text] --> E[Embedding]
  E --> V["pgvector: cosine similarity<br/>top 20, score ≥ 0.2"]
  V --> R[LLM reranker]
  R --> UI[Final ranked results]
```

> Tip: tune `minSimilarity` — higher (e.g. `0.4`) gives fewer but cleaner candidates; lower gives better recall but more work for the reranker.

## Notes

- Embeddings use OpenRouter’s OpenAI-compatible `/embeddings` endpoint via `OpenAIEmbeddings` and a provider abstraction (`EmbeddingService`).
- The IVFFlat index is created at migration time; if it fails on an empty database, insert one image first, then create the index manually.
- API keys stay on the server only; the React app talks to `/api` through the Vite dev proxy.

# Ex

1. Add classifier/router agent to the flow, regular image and reciept image
2. if its recognized as reciepet - classify it {category, sum, date , title}
3. save it in the structured DB
4. create in the client a report to show the information - Charts

