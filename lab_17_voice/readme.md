# Lab 17 — Voice chat (speech-to-text → LangGraph → text-to-speech)

A small chat UI where you can **type** or **record your voice**. A LangGraph graph transcribes the audio, answers with a chat model (streamed token by token), and can **speak the answer back** as an MP3 that starts playing while it is still being generated. Every model is an **OpenRouter** model.

Architecture diagram (browser · server · OpenRouter): [`architecture.html`](./architecture.html)

Flow explainer (what streams, what's buffered, formats): [`flow.html`](./flow.html)

## Run

```bash
cd lab_17_voice/server
cp .env.example .env        # set OPENROUTER_API_KEY
npm install
npm run dev                 # builds ui/app.ts → public/app.js, starts http://localhost:3017
```

Open http://localhost:3017 and allow microphone access. Tap the mic to start recording and tap again to send.

## Models (`.env`)

| Var | Default | OpenRouter endpoint |
|---|---|---|
| `STT_MODEL` | `openai/gpt-4o-mini-transcribe` | `POST /api/v1/audio/transcriptions` |
| `CHAT_MODEL` | `openai/gpt-4o-mini` | `POST /api/v1/chat/completions` (via `@langchain/openrouter`) |
| `TTS_MODEL` / `TTS_VOICE` | `elevenlabs/eleven-flash-v2.5` / `sarah` | `POST /api/v1/audio/speech` |

To list other models and their voices: `curl https://openrouter.ai/api/v1/audio/speech/models` and `.../audio/transcriptions/models`.

## Graph (`server/src/graph.ts`)

```
START ─┬─ audio? ─► transcribe ─┐
       └─ text   ─► user_text  ─┴─► respond ─┬─ voice? ─► speak ─► END
                                             └──────────────────► END
```

- `transcribe` sends the base64 clip to OpenRouter speech-to-text and turns the result into a `HumanMessage`.
- `respond` calls `ChatOpenRouter`. Tokens stream out through `streamMode: "messages"`.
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
  architecture.html    architecture diagram
  flow.html            explainer page
  server/
    src/openrouter.ts  config + STT / TTS fetch calls
    src/graph.ts       LangGraph
    src/server.ts      Express routes (SSE + audio pipe)
    ui/app.ts          chat UI logic (TypeScript → public/app.js)
    public/index.html  chat UI
```
