# 🖼️ Lab 12 · Image RAG Server

> Express + TypeScript backend for a **visual RAG** demo: upload a photo, let a vision agent describe it in searchable text, store the embedding in **PostgreSQL + pgvector**, then search by keyword and let an **LLM reranker** order the results.

Part of the [Lab 12 project](../readme.md). This document covers the **server only**.

---

## Table of Contents

- [Overview](#overview)
- [Tech Stack](#tech-stack)
- [How It Works](#how-it-works)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Available Scripts](#available-scripts)
- [API Reference](#api-reference)
- [Troubleshooting](#troubleshooting)
- [Notes](#notes)

---

## Overview

| Path        | What happens                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------------- |
| **Index**   | `POST /api/images/upload` saves the file, a vision agent writes a searchable description, the text is embedded and stored in `image_documents`. |
| **Search**  | `GET /api/images/search?q=…` embeds the query, pgvector returns the top **20** by cosine similarity, the reranker scores and explains each hit. |

---

## Tech Stack

| Layer          | Technology                                                    |
| -------------- | ------------------------------------------------------------- |
| Runtime        | Node.js 20+                                                   |
| HTTP           | Express 5, `cors`, `multer` (uploads)                         |
| Agents         | LangChain `createAgent` for indexing and reranking            |
| LLM + Embeddings | OpenRouter (OpenAI-compatible API) via `@langchain/openai`  |
| Database       | PostgreSQL 17 + pgvector, accessed with `pg`                  |
| Validation     | `zod` for env config and agent output                         |
| Dev tooling    | TypeScript, `tsx`                                             |

---

## How It Works

```mermaid
flowchart LR
  subgraph Index["📥 Index · POST /api/images/upload"]
    direction LR
    U1[Image file] --> S1[Save to uploads/]
    S1 --> V1[Vision agent<br/>title · tags · objects · indexedText]
    V1 --> E1[Embed indexedText<br/>1536 dims]
    E1 --> DB1[(image_documents)]
  end

  subgraph Search["🔎 Search · GET /api/images/search?q="]
    direction LR
    Q1[Query text] --> E2[Embed query]
    E2 --> DB2[(pgvector · top 20)]
    DB2 --> R1[Reranker agent<br/>score 0–1 + reason]
    R1 --> Out[Ranked results]
  end
```

### Indexing

1. **Save**: multer writes the file to `UPLOAD_DIR` with a UUID filename.
2. **Describe**: the vision agent (`OPENROUTER_VISION_MODEL`) returns strict JSON: `title`, `description`, `objects`, `scene`, `colors`, `extractedText`, `categories`, `tags`, `searchableKeywords`, and `indexedText`. If `indexedText` is empty, it is rebuilt from the other fields.
3. **Embed**: `indexedText` is embedded with `EMBEDDING_MODEL`. The vector length must equal `EMBEDDING_DIMENSION`.
4. **Store**: the row and vector are inserted into `image_documents`.
5. **Rollback**: if any step fails, the saved file is deleted.

### Searching

1. **Embed** the trimmed query.
2. **Retrieve** the 20 nearest rows by cosine distance (`embedding <=> query`).
3. **Rerank** the candidates with `OPENROUTER_RERANKER_MODEL`. The reranker can drop weak matches, scores each kept item from 0 to 1, and gives a short reason.
4. **Respond** with the reranked list. Each result includes `similarity` (vector score) and `relevanceScore` (reranker score).

---

## Project Structure

```txt
server/
├── src/
│   ├── server.ts                  # Entry point: loads .env, starts Express
│   ├── app.ts                     # Express app, CORS, /uploads static, error handler
│   ├── config/
│   │   └── env.ts                 # Zod-validated environment config
│   ├── routes/
│   │   └── image.routes.ts        # /health, /images/upload, /images/search
│   ├── controllers/
│   │   └── image.controller.ts    # Request handling for upload + search
│   ├── services/
│   │   ├── image-indexing-agent.service.ts  # Vision agent → ImageIndex
│   │   ├── reranker-agent.service.ts        # LLM reranker agent
│   │   ├── openrouter-embedding.service.ts  # Embeddings via OpenRouter
│   │   ├── pgvector.service.ts              # Insert + vector search queries
│   │   ├── image-search.service.ts          # Search pipeline orchestration
│   │   └── image-storage.service.ts         # Upload dir + file handling
│   ├── lib/
│   │   └── openrouter.ts          # Shared ChatOpenAI factory
│   ├── utils/
│   │   ├── vision.ts              # Image → base64 data URL, MIME allow-list
│   │   └── json-parse.ts          # Parses JSON from agent output
│   ├── types/
│   │   └── image-rag.types.ts     # Shared types
│   └── db/
│       ├── pool.ts                # pg connection pool
│       ├── run-migration.ts       # Applies the SQL migration
│       └── migrations/
│           └── 001_create_image_rag_tables.sql
├── uploads/                       # Stored images (served at /uploads)
├── .env.example
├── package.json
└── tsconfig.json
```

---

## Getting Started

### Prerequisites

- **Node.js 20+**
- **Docker** (for PostgreSQL with pgvector)
- An **OpenRouter API key**

### 1. Start PostgreSQL + pgvector

From the `lab_12/` folder:

```bash
docker compose up -d
```

This starts `pgvector/pgvector:pg17` on port `5432` with database `image_rag`.

### 2. Configure environment

```bash
cd server
cp .env.example .env
```

Then set `OPENROUTER_API_KEY` in `.env`. See [Environment Variables](#environment-variables).

### 3. Install and migrate

```bash
npm install
npm run migrate
```

The migration enables the `vector` and `pgcrypto` extensions, creates `image_documents`, and adds an IVFFlat index on `embedding`.

### 4. Run the server

```bash
npm run dev
```

The API is available at **http://localhost:3001**. Check it with:

```bash
curl http://localhost:3001/api/health
# {"ok":true}
```

---

## Environment Variables

Loaded from `server/.env` and validated at startup. Missing required values stop the server with a clear error.

| Variable                   | Required | Default                           | Description                                            |
| -------------------------- | :------: | --------------------------------- | ------------------------------------------------------ |
| `PORT`                     |          | `3001`                            | HTTP port                                              |
| `DATABASE_URL`             | ✅       | —                                 | PostgreSQL connection string                           |
| `OPENROUTER_API_KEY`       | ✅       | —                                 | OpenRouter API key (server-side only)                  |
| `OPENROUTER_BASE_URL`      |          | `https://openrouter.ai/api/v1`    | OpenAI-compatible base URL                             |
| `OPENROUTER_VISION_MODEL`  |          | `openai/gpt-4o-mini`              | Model used to describe uploaded images                 |
| `OPENROUTER_RERANKER_MODEL`|          | `openai/gpt-4o-mini`              | Model used to rerank search candidates                 |
| `EMBEDDING_MODEL`          |          | `text-embedding-3-small`          | Embedding model                                        |
| `EMBEDDING_DIMENSION`      |          | `1536`                            | Must match the model and the `vector(N)` column        |
| `UPLOAD_DIR`               |          | `uploads`                         | Upload folder (relative to `server/` or absolute)      |
| `MAX_UPLOAD_MB`            |          | `10`                              | Max upload size in megabytes                           |

> ⚠️ If you change `EMBEDDING_MODEL` to one with a different output size, update `EMBEDDING_DIMENSION` **and** the `vector(N)` column in the migration.

---

## Available Scripts

| Script               | Command                          | What it does                                 |
| -------------------- | -------------------------------- | -------------------------------------------- |
| `npm run dev`        | `tsx watch src/server.ts`        | Dev server with auto-reload                  |
| `npm start`          | `tsx src/server.ts`              | Run once without watching                    |
| `npm run build`      | `tsc`                            | Compile TypeScript                           |
| `npm run typecheck`  | `tsc --noEmit`                   | Type-check without emitting files            |
| `npm run migrate`    | `tsx src/db/run-migration.ts`    | Apply `001_create_image_rag_tables.sql`      |

---

## API Reference

Base URL: `http://localhost:3001`

### `GET /api/health`

Liveness check.

```json
{ "ok": true }
```

### `POST /api/images/upload`

Upload and index an image.

- **Content-Type:** `multipart/form-data`
- **Field:** `image` (single file)
- **Accepted types:** `png`, `jpg`, `jpeg`, `webp`
- **Max size:** `MAX_UPLOAD_MB` (default 10 MB)

```bash
curl -F "image=@red-car.jpg" http://localhost:3001/api/images/upload
```

**`201 Created`**

```json
{
  "image": {
    "id": "7c1e…",
    "imageUrl": "/uploads/7c1e….jpg",
    "title": "Red sports car on a city street",
    "description": "A glossy red sports car parked…",
    "tags": ["car", "red", "street"],
    "objects": ["car", "wheel", "building"]
  }
}
```

**Errors**

| Status | Cause                                              |
| :----: | -------------------------------------------------- |
| `400`  | Missing `image` field, or file larger than the limit |
| `500`  | Unsupported type, or a failure in indexing / storage |

### `GET /api/images/search?q=<query>`

Semantic search with LLM reranking.

```bash
curl "http://localhost:3001/api/images/search?q=red+car"
```

**`200 OK`**

```json
{
  "query": "red car",
  "results": [
    {
      "id": "7c1e…",
      "imageUrl": "/uploads/7c1e….jpg",
      "title": "Red sports car on a city street",
      "description": "A glossy red sports car parked…",
      "tags": ["car", "red", "street"],
      "objects": ["car", "wheel", "building"],
      "similarity": 0.61,
      "relevanceScore": 0.95,
      "rerankerReason": "Clearly shows a red car as the main subject."
    }
  ]
}
```

| Field            | Meaning                                                    |
| ---------------- | ---------------------------------------------------------- |
| `similarity`     | Cosine similarity from pgvector (`1 − distance`)          |
| `relevanceScore` | Reranker score from 0 to 1                                 |
| `rerankerReason` | Short explanation from the reranker                        |

Returns `results: []` when nothing matches. A missing or blank `q` returns `400`.

### `GET /uploads/<filename>`

Serves stored images directly. `imageUrl` values in responses are relative to this path.

---

## Troubleshooting

| Symptom | Likely fix |
| ------- | ---------- |
| `Invalid environment configuration` at startup | Check `server/.env`. `DATABASE_URL` and `OPENROUTER_API_KEY` are required. |
| `Embedding dimension mismatch` | `EMBEDDING_DIMENSION` doesn't match the embedding model. Update it and the `vector(N)` column. |
| `type "vector" does not exist` during migration | Use the `pgvector/pgvector` image from `docker-compose.yml`, not plain Postgres. |
| Migration fails on the IVFFlat index | Insert at least one image first, then create the index manually. |
| Search returns nothing | Upload an image first, and confirm rows exist in `image_documents`. |
| Images don't load in the UI | Check `UPLOAD_DIR` and that the file exists in `server/uploads/`. |

Quick DB check:

```bash
psql postgres://postgres:postgres@localhost:5432/image_rag \
  -c "SELECT id, title, left(indexed_text, 80) AS preview FROM image_documents;"
```

---

## Notes

- **Demo scope:** this is a learning project, not a production image service. There is no authentication, and uploads are stored on local disk.
- **Keys stay server-side:** the React client talks to `/api` through the Vite dev proxy and never sees `OPENROUTER_API_KEY`.
- **Provider swap:** embeddings go through the `EmbeddingService` interface, so another provider can be plugged in without changing search or indexing code.
- **Candidate pool:** search retrieves a fixed set of 20 vector candidates (`VECTOR_CANDIDATE_LIMIT`) before reranking.
