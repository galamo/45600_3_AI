# Lab 19 — Ticket Voice Agent (Voice UI → LangGraph → Lab 9 Ticket MCP)

A voice & text chat agent (modeled after Lab 17) that connects to `lab_9_ticket_management_mcp` over Streamable HTTP MCP. Ask questions or give ticket commands by typing or speaking, and hear the agent's answer streamed back as MP3 audio.

## Architecture

```
Browser (Mic / Text + Audio Player)
  │  POST /api/chat (SSE: node / transcript / tool / token / audio / done)
  │  GET  /api/tts/:id (streamed MP3)
  ▼
Lab 19 Server (Express + LangGraph, port 3019)
  ├── OpenRouter: STT (transcribe), Chat LLM (with MCP tools), TTS (speak)
  └── MCP Client (Streamable HTTP + JWT Bearer)
        ▼
Lab 9 Ticket Management MCP (http://localhost:3300/mcp)
        ▼
Lab 9 Backend (http://localhost:4000)
```

## Run

1. Start the Lab 9 backend and MCP server:

```bash
# Terminal 1 — Lab 9 backend (port 4000)
cd lab_9_ticket_management_mcp/backend
npm start

# Terminal 2 — Lab 9 MCP server (port 3300)
cd lab_9_ticket_management_mcp/mcp-server
npm start
```

2. Configure and start Lab 19:

```bash
cd lab_19_voice_agent/server
cp .env.example .env   # set OPENROUTER_API_KEY and MCP_PASSWORD (or MCP_TOKEN)
npm install
npm run dev            # http://localhost:3019
```

Open http://localhost:3019, verify the header shows `MCP: 6 tools` (or `2 tools` for viewer), and ask questions by voice or text (e.g., *"What tickets are assigned to Alice?"*, *"List all users"*, *"Create a ticket titled Fix login bug"*).

## Graph (`server/src/graph.ts`)

```
START ─┬─ audio? ─► transcribe ─┐
       └─ text   ─► user_text  ─┴─► agent ◄─► tools (Lab 9 MCP)
                                      │
                                      ├─ voice? ─► speak ─► END
                                      └─────────► END
```
