# Lab 17 — Voice chat (speech-to-text → LangGraph → text-to-speech)

A chat UI for typed and spoken construction pricing questions. Every turn retrieves relevant entries from PostgreSQL before generating a short, streamed answer. Optional voice replies stream as MP3. All models run on OpenRouter.

Architecture diagram (browser · server · OpenRouter): [`architecture.html`](./architecture.html)

Flow explainer (what streams, what's buffered, formats): [`flow.html`](./flow.html)

## Run

```bash
cd lab_17_voice
docker compose up -d --wait  # PostgreSQL + pgvector
cd server
cp .env.example .env         # if you don't already have .env; set OPENROUTER_API_KEY
npm install
npm run ingest               # imports ../../lab_7_RAG/data/pricing.txt
npm run dev                  # http://localhost:3017
```

Open http://localhost:3017 and allow microphone access. Tap the mic to start recording and tap again to send.

## Open WebUI client

Open WebUI is the Docker chat client. It calls the same server over the OpenAI API, so a typed message still runs the pricing graph, and the microphone and read-aloud buttons use this server's speech-to-text and text-to-speech.

Start the Node server first (`npm run dev` in `server/`), then:

```bash
cd lab_17_voice
docker compose up -d open-webui
```

Open http://localhost:3000. The model list has `lab17-pricing`. Use the microphone to dictate a question, and the speaker control on a reply to hear it. Voice is handled by Open WebUI calling `POST /v1/audio/transcriptions` and `POST /v1/audio/speech`; the graph itself answers in text.

| Route | What Open WebUI sends | What runs |
|---|---|---|
| `GET /v1/models` | model discovery | returns `lab17-pricing` |
| `POST /v1/chat/completions` | the conversation, streamed | pricing graph (`retrieve` → `respond`) |
| `POST /v1/audio/transcriptions` | multipart audio file | OpenRouter speech-to-text |
| `POST /v1/audio/speech` | `{ input }` | OpenRouter text-to-speech |

Re-run `npm run ingest` after editing the pricing file or changing `EMBEDDING_MODEL`. This replaces the existing entries without creating duplicates. PostgreSQL uses port `5435` by default; if you set `PG_PORT` for Compose, update the port in `server/.env`'s `DATABASE_URL` too.

## Models (`.env`)

| Var | Default | OpenRouter endpoint |
|---|---|---|
| `STT_MODEL` | `openai/gpt-4o-mini-transcribe` | `POST /api/v1/audio/transcriptions` |
| `CHAT_MODEL` | `openai/gpt-4o-mini` | `POST /api/v1/chat/completions` (via `@langchain/openrouter`) |
| `EMBEDDING_MODEL` | `openai/text-embedding-3-small` | `POST /api/v1/embeddings` |
| `TTS_MODEL` / `TTS_VOICE` | `elevenlabs/eleven-flash-v2.5` / `sarah` | `POST /api/v1/audio/speech` |

To list other models and their voices: `curl https://openrouter.ai/api/v1/audio/speech/models` and `.../audio/transcriptions/models`.

## Graph (`server/src/graph.ts`)

```
START ─┬─ audio? ─► transcribe ─┐
       └─ text   ─► user_text  ─┴─► retrieve ─► respond ─┬─ voice? ─► speak ─► END
                                                         └──────────────────► END
```

- `transcribe` sends the base64 clip to OpenRouter speech-to-text and turns the result into a `HumanMessage`.
- `retrieve` resolves follow-ups using recent history and searches pgvector for the closest pricing entries.
- `respond` answers from those entries or says the price is not listed. Tokens stream out through `streamMode: "messages"`.
- `speak` queues the reply text and returns `/api/tts/:id`. No audio is made yet.
- `MemorySaver` keeps the conversation per `threadId`.

## API (`server/src/server.ts`)

| Route | In | Out |
|---|---|---|
| `POST /api/chat` | `{ threadId, text? , audio?(base64), mimeType?, voice }` | SSE: `node`, `transcript`, `token`, `audio`, `done`, `error` |
| `GET /api/tts/:id` | `?download=1` for attachment | `audio/mpeg`, piped chunk by chunk from OpenRouter, then cached |
| `POST /api/tts` | `{ text }` | `{ url }` (the "Read aloud" button) |

## Files

```
lab_17_voice/
  compose.yaml         PostgreSQL and the Open WebUI client
  db/init.sql          pgvector schema
  architecture.html    architecture diagram
  flow.html            explainer page
  server/
    src/openrouter.ts  config + STT / TTS / embedding calls
    src/ingest.ts      pricing import command
    src/rag.ts         chunking, storage and retrieval
    src/graph.ts       LangGraph
    src/server.ts      Express routes (SSE + audio pipe)
    ui/app.ts          chat UI logic (TypeScript → public/app.js)
    public/index.html  chat UI
```



# HW
1. Try to connect lab_17 to lab_9_c. 
