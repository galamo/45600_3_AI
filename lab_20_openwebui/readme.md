# Lab 20 — Open WebUI in front of a LangGraph agent

Open WebUI runs in Docker and is the chat client. Behind it is a small LangGraph agent written in Node.js and TypeScript, running on your machine in dev mode. Open WebUI treats the agent as an OpenAI-compatible model called `lab20-agent`, so every message you type, and everything you say in voice mode, goes through the agent.

## Architecture

```
Browser ──► Open WebUI (Docker, http://localhost:3001)
                │  OpenAI API over http://host.docker.internal:3020/v1
                ▼
            Lab 20 agent (Node + Express + LangGraph, npm run dev, port 3020)
                ├── /v1/chat/completions   → LangGraph agent ──► OpenRouter chat model
                ├── /v1/audio/transcriptions → OpenRouter speech-to-text
                └── /v1/audio/speech         → OpenRouter text-to-speech
```

## Run

1. Start the agent in dev mode. It restarts when you save a file.

```bash
cd lab_20_openwebui/server
cp .env.example .env      # set OPENROUTER_API_KEY
npm install
npm run dev               # http://localhost:3020
```

2. Start Open WebUI in Docker:

```bash
cd lab_20_openwebui
docker compose up -d
```

3. Open http://localhost:3001. The first start takes about a minute. There is no login, and `lab20-agent` is already selected.

Try these:

- *What is 1234 × 5678?* (the agent calls the `calculator` tool)
- *What time is it in Tokyo?* (the agent calls `get_current_time`)
- *Explain what LangGraph is in two sentences.* (the agent answers without a tool)

Each request shows up in the `npm run dev` terminal.

## Voice mode

Voice needs no extra setup: `compose.yaml` points Open WebUI's speech settings at the agent server.

| In Open WebUI | Route it calls | What runs |
|---|---|---|
| Microphone button (dictate) | `POST /v1/audio/transcriptions` | OpenRouter speech-to-text |
| Speaker button on a reply (read aloud) | `POST /v1/audio/speech` | OpenRouter text-to-speech |
| Headphones button (call mode) | both, in a loop | speech-to-text → agent → text-to-speech |

The browser asks for microphone access the first time. It allows this on `localhost` without HTTPS.

## The agent (`server/src/graph.ts`)

```
START ─► agent ◄─► tools
           │
           └─► END   (when the model stops asking for tools)
```

- `agent`: the OpenRouter chat model (`CHAT_MODEL`) with two tools bound to it.
- `tools`: LangGraph's `ToolNode` runs the requested tools (`get_current_time`, `calculator`) and returns their results to the agent.

There is no checkpointer: Open WebUI sends the whole conversation with every request, so the graph gets the history in `messages`. To add a capability, write another `tool(...)` and add it to the `tools` array.

## OpenAI-compatible routes (`server/src/server.ts`)

| Route | Purpose |
|---|---|
| `GET /health` | liveness check |
| `GET /v1/models` | lists the one model, `lab20-agent` |
| `POST /v1/chat/completions` | runs the graph; streams the agent's tokens as OpenAI SSE chunks |
| `POST /v1/audio/transcriptions` | multipart audio file → `{ text }` |
| `POST /v1/audio/speech` | `{ input, voice }` → MP3 |

Test without Open WebUI:

```bash
curl -N localhost:3020/v1/chat/completions -H 'content-type: application/json' \
  -d '{"model":"lab20-agent","stream":true,"messages":[{"role":"user","content":"What is 17% of 2350?"}]}'
```

## Configuration

`server/.env`:

| Variable | Default |
|---|---|
| `PORT` | `3020` |
| `OPENROUTER_API_KEY` | required |
| `CHAT_MODEL` | `openai/gpt-4o-mini` |
| `STT_MODEL` | `openai/gpt-4o-mini-transcribe` |
| `TTS_MODEL` | `elevenlabs/eleven-flash-v2.5` |
| `TTS_VOICE` | `sarah` |

In `compose.yaml`, `ENABLE_PERSISTENT_CONFIG: "false"` makes Open WebUI read its settings from the file on every start, so changes made in the admin panel are lost on restart. Title, tag, follow-up and autocomplete generation are turned off because Open WebUI would send those background tasks to the agent too.

## Troubleshooting

- **Port 3001 is taken:** run `OPENWEBUI_PORT=3002 docker compose up -d`. Lab 17's Open WebUI uses 3000.
- **No models in Open WebUI:** check that `npm run dev` is running, then run `docker compose exec open-webui curl -s http://host.docker.internal:3020/v1/models`.
- **Linux with plain Docker Engine:** uncomment the `extra_hosts` lines in `compose.yaml` so `host.docker.internal` resolves. Leave them commented on Docker Desktop and Rancher Desktop, where that line sends traffic to the VM instead of your machine.
- **Reset Open WebUI (chats and settings):** `docker compose down -v`.

## Files

```
lab_20_openwebui/
  compose.yaml          Open WebUI (Docker), wired to the agent for chat and voice
  server/
    src/config.ts       settings from .env
    src/graph.ts        the LangGraph agent and its tools
    src/audio.ts        OpenRouter speech-to-text and text-to-speech
    src/server.ts       OpenAI-compatible Express API
```
