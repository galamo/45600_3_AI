# Lab 21: live language detection with Open WebUI, LangGraph and Socket.IO

You record a question in Open WebUI, which runs in Docker. **`elevenlabs/scribe-v2` on OpenRouter** transcribes the recording and detects its language, with a confidence score. Every model goes through OpenRouter, so `OPENROUTER_API_KEY` is the only key you need. A LangGraph agent written in Node.js and TypeScript has one job: report the language you spoke. It streams a short sentence back to Open WebUI, written in that language. Whenever the language changes, the server pushes the change over Socket.IO to a live page, and the page changes its color, text direction (LTR/RTL), greeting and title to match.

## Architecture

```
Browser ──► Open WebUI (Docker, http://localhost:3002)
   │            │  OpenAI API over http://host.docker.internal:3021/v1
   │            ▼
   │        Lab 21 server (Node + Express + LangGraph, npm run dev, port 3021)
   │            ├── /v1/audio/transcriptions → OpenRouter elevenlabs/scribe-v2 (verbose_json)
   │            │                               transcript + language + confidence ──┐
   │            ├── /v1/chat/completions     → LangGraph detector agent ◄─────────────┘ (Open WebUI sends the transcript)
   │            └── /v1/audio/speech         → OpenRouter text-to-speech (read aloud)
   │                       │
   │                       │ Socket.IO: transcript, detected, language_changed, token, done
   ▼                       ▼
Live language monitor (http://localhost:3021/)
```

## Run

1. Start the agent:

```bash
cd lab_21_language_detect/server
cp .env.example .env      # set OPENROUTER_API_KEY
npm install
npm run dev               # http://localhost:3021
```

2. Start Open WebUI:

```bash
cd lab_21_language_detect
docker compose up -d
```

3. Open both pages side by side:
   - **Live monitor:** http://localhost:3021
   - **Open WebUI:** http://localhost:3002. The first start takes about a minute. There is no login, and `lab21-language-detector` is already selected.

4. In Open WebUI, click the **microphone** and say something, or use the **headphones** button (call mode) to talk continuously. Switch languages between questions, for example Hebrew, then English, then French. The monitor re-themes itself each time the language changes, and the change shows up in its *Language changes* list.

No microphone? Type a sentence in the monitor's test box at the bottom. It runs the same agent and sends the same socket events.

## The agent (`server/src/graph.ts`)

```
START ─► detect ─┬─ language changed ─► announce ─► respond ─► END
                 └─ same language ─────────────────► respond ─► END
```

| Node | What it does |
|---|---|
| `detect` | **Recorded question:** uses the language and confidence that `elevenlabs/scribe-v2` detected in the audio (`heard`, set by the server). `Intl` converts it to a full record: English name, native name, direction. No model call is needed. **Typed question** (no audio): falls back to a structured-output LLM call. Either way, it compares the result with the previous language and writes a `detected` custom event. |
| `announce` | Runs only when the language changed. Writes a `language_changed` custom event. |
| `respond` | Streams one or two sentences **in the detected language** saying which language it heard. It never answers the question itself. |

State is kept per conversation: a `MemorySaver` checkpointer uses the Open WebUI chat id as the `thread_id`. Open WebUI sends that id in the `X-OpenWebUI-Chat-Id` header because `ENABLE_FORWARD_USER_INFO_HEADERS` is on. This is how the graph knows the language of the previous turn, so it can tell whether the language changed. A turn with no detectable language, such as "12345", returns `und`. It does not change the current language, and the reply asks you for a full sentence.

The server streams the graph with `streamMode: ["messages", "custom"]`:
- `messages`: tokens from the `respond` node become OpenAI SSE chunks for Open WebUI, and `token` socket events for the monitor
- `custom`: the `detected` and `language_changed` events written with `config.writer` become socket events

## Language detection from audio (`server/src/scribe.ts`)

The server sends each recording to OpenRouter's `/audio/transcriptions` with `model: "elevenlabs/scribe-v2"` and `response_format: "verbose_json"`. The verbose format adds the spoken language to the transcript:

```json
{ "text": "שלום. מה השעה עכשיו בתל אביב?", "language": "heb", "language_confidence": 0.99997, "duration": 2.27,
  "segments": [{ "start": 0, "end": 2.27, "text": "…" }] }
```

Open WebUI then sends the transcript to `/v1/chat/completions`. The server matches that text to the language Scribe detected and passes it to the graph. If you edit the transcript before sending it, the match fails, and the LLM detects the language from the text instead.

Only some OpenRouter speech models return `language`. `openai/gpt-transcribe` rejects `verbose_json`, and `openai/gpt-4o-mini-transcribe` returns text only, which is why Scribe is used here. If the Scribe call fails, the server falls back to `STT_MODEL` plus LLM detection, and the log says so.

## Socket.IO events (server → monitor)

| Event | Payload | When |
|---|---|---|
| `state` | `{ language }` | on connect: the last known language |
| `transcript` | `{ text, languageCode, confidence, model }` | speech-to-text finished |
| `detecting` | `{ chatId, text }` | a run started |
| `detected` | `{ chatId, language, previous, changed }` | every run |
| `language_changed` | `{ chatId, from, to }` | **only when the language changes** |
| `token` | `{ chatId, token }` | each streamed piece of the agent's sentence |
| `done` | `{ chatId, answer }` | a run finished |

## Test without a browser

```bash
# Streamed, the way Open WebUI calls it
curl -N localhost:3021/v1/chat/completions -H 'content-type: application/json' -H 'x-chat-id: demo' \
  -d '{"model":"lab21-language-detector","stream":true,"messages":[{"role":"user","content":"Bonjour tout le monde"}]}'

# Voice: generate Hebrew speech on macOS and transcribe it
say -v Carmit -o he.aiff "שלום, מה שלומך?" && afconvert -f WAVE -d LEI16@16000 he.aiff he.wav
curl -s localhost:3021/v1/audio/transcriptions -F file=@he.wav
```

## Configuration (`server/.env`)

| Variable | Default |
|---|---|
| `PORT` | `3021` |
| `OPENROUTER_API_KEY` | required |
| `SCRIBE_MODEL` | `elevenlabs/scribe-v2` (speech-to-text and language detection) |
| `CHAT_MODEL` | `openai/gpt-4o-mini` (the reply, and detection for typed text) |
| `STT_MODEL` | `openai/gpt-4o-mini-transcribe` (fallback only) |
| `TTS_MODEL` / `TTS_VOICE` | `elevenlabs/eleven-flash-v2.5` / `sarah` |

## Troubleshooting

- **Port 3002 is taken:** run `OPENWEBUI_PORT=3003 docker compose up -d`, and change the *Open WebUI* link in `server/public/index.html` to match. Lab 17 uses port 3000 and Lab 20 uses 3001.
- **No models in Open WebUI:** check that `npm run dev` is running, then run `docker compose exec open-webui curl -s http://host.docker.internal:3021/v1/models`.
- **Log says `elevenlabs/scribe-v2 failed`:** the recording still gets a transcript from `STT_MODEL`, but the language comes from the LLM. Check your OpenRouter credits and the error text.
- **The monitor's dot is red:** the socket is disconnected, so check the server. The page reconnects by itself.
- **Linux with plain Docker Engine:** uncomment `extra_hosts` in `compose.yaml`.
- **Reset Open WebUI:** `docker compose down -v`.

## Files

```
lab_21_language_detect/
  compose.yaml            Open WebUI (Docker), wired to the agent for chat and voice
  server/
    src/config.ts         settings from .env
    src/graph.ts          the LangGraph language-detector agent
    src/scribe.ts         OpenRouter elevenlabs/scribe-v2: transcript + spoken language
    src/language.ts       language code → names, direction and greeting (Intl)
    src/audio.ts          OpenRouter text-to-speech (and fallback speech-to-text)
    src/server.ts         OpenAI-compatible API + Socket.IO
    public/index.html     live language monitor (Socket.IO client)
```
