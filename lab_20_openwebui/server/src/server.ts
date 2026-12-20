/**
 * OpenAI-compatible API in front of the LangGraph agent, for Open WebUI (Docker):
 *  GET  /health                    → liveness check
 *  GET  /v1/models                 → the one "model" Open WebUI lists: the agent
 *  POST /v1/chat/completions       → runs the graph; streams tokens as OpenAI SSE chunks
 *  POST /v1/audio/transcriptions   → voice in  (Open WebUI microphone / call mode)
 *  POST /v1/audio/speech           → voice out (read aloud / call mode)
 */
import { randomUUID } from "node:crypto";
import express, { type Request, type Response } from "express";
import multer from "multer";
import { AIMessage, HumanMessage, type BaseMessage } from "@langchain/core/messages";
import { config } from "./config.js";
import { audioFormat, speak, transcribe } from "./audio.js";
import { graph } from "./graph.js";

const AGENT_MODEL = "lab20-agent";

const app = express();
app.use(express.json({ limit: "10mb" }));
app.use((req, _res, next) => {
  if (req.path !== "/health") console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
  next();
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

type Incoming = { role?: string; content?: unknown };

/** OpenAI content is a string or an array of parts; keep the text parts. */
function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (part && typeof part === "object" && "text" in part ? String(part.text ?? "") : ""))
    .join("");
}

/** Open WebUI's chat history → LangChain messages. The last one must be the user's question. */
function toMessages(incoming: Incoming[]): BaseMessage[] {
  const turns = incoming.filter((m) => m.role === "user" || m.role === "assistant");
  const last = turns.at(-1);
  if (!last || last.role !== "user" || !textOf(last.content).trim()) {
    throw Object.assign(new Error("A user message is required"), { status: 400 });
  }
  return turns.map((m) => (m.role === "user" ? new HumanMessage(textOf(m.content)) : new AIMessage(textOf(m.content))));
}

function chunk(id: string, created: number, delta: Record<string, string>, finish: string | null) {
  return { id, object: "chat.completion.chunk", created, model: AGENT_MODEL, choices: [{ index: 0, delta, finish_reason: finish }] };
}

/** Run the graph; call onToken for each piece of the agent's answer as it streams. */
async function runAgent(messages: BaseMessage[], onToken?: (token: string) => void): Promise<string> {
  let answer = "";
  const stream = await graph.stream({ messages }, { streamMode: "messages" });
  for await (const [msg, meta] of stream) {
    const node = (meta as { langgraph_node?: string }).langgraph_node;
    // Only the agent's text: skips tool results and the empty chunks of tool-call requests.
    if (node === "agent" && typeof msg.content === "string" && msg.content) {
      answer += msg.content;
      onToken?.(msg.content);
    }
  }
  return answer;
}

app.get("/health", (_req, res) => {
  res.json({ ok: true, model: AGENT_MODEL, chatModel: config.CHAT_MODEL });
});

app.get("/v1/models", (_req, res) => {
  res.json({ object: "list", data: [{ id: AGENT_MODEL, object: "model", created: 0, owned_by: "lab20" }] });
});

app.post("/v1/chat/completions", async (req, res) => {
  const id = `chatcmpl-${randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  try {
    const messages = toMessages((req.body?.messages ?? []) as Incoming[]);

    if (req.body?.stream !== true) {
      const answer = await runAgent(messages);
      res.json({
        id,
        object: "chat.completion",
        created,
        model: AGENT_MODEL,
        choices: [{ index: 0, message: { role: "assistant", content: answer }, finish_reason: "stop" }],
      });
      return;
    }

    res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
    const send = (data: unknown) => res.write(`data: ${JSON.stringify(data)}\n\n`);
    send(chunk(id, created, { role: "assistant" }, null));
    await runAgent(messages, (token) => send(chunk(id, created, { content: token }, null)));
    send(chunk(id, created, {}, "stop"));
    res.end("data: [DONE]\n\n");
  } catch (err) {
    const status = (err as { status?: number }).status ?? 500;
    const message = err instanceof Error ? err.message : "request failed";
    console.error("chat failed:", message);
    if (res.headersSent) {
      res.write(`data: ${JSON.stringify(chunk(id, created, { content: `\n\n[error] ${message}` }, "stop"))}\n\n`);
      res.end("data: [DONE]\n\n");
      return;
    }
    res.status(status).json({ error: { message, type: status === 400 ? "invalid_request_error" : "server_error" } });
  }
});

app.post("/v1/audio/transcriptions", upload.single("file"), async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file?.buffer.length) {
      res.status(400).json({ error: { message: "file is required", type: "invalid_request_error" } });
      return;
    }
    const text = await transcribe(file.buffer.toString("base64"), audioFormat(file.mimetype, file.originalname));
    console.log(`  heard: ${text}`);
    res.json({ text });
  } catch (err) {
    res.status(502).json({ error: { message: err instanceof Error ? err.message : "transcription failed", type: "server_error" } });
  }
});

app.post("/v1/audio/speech", async (req, res) => {
  const text = typeof req.body?.input === "string" ? req.body.input.trim() : "";
  if (!text) {
    res.status(400).json({ error: { message: "input is required", type: "invalid_request_error" } });
    return;
  }
  const voice = typeof req.body?.voice === "string" && req.body.voice ? req.body.voice : undefined;
  try {
    const upstream = await speak(text, voice);
    res.setHeader("Content-Type", upstream.headers.get("content-type") || "audio/mpeg");
    for await (const part of upstream.body as unknown as AsyncIterable<Uint8Array>) {
      if (!res.destroyed) res.write(Buffer.from(part));
    }
    res.end();
  } catch (err) {
    if (!res.headersSent) res.status(502).json({ error: { message: err instanceof Error ? err.message : "speech failed", type: "server_error" } });
    else res.end();
  }
});

app.listen(config.PORT, () => {
  console.log(`Lab 20 agent on http://localhost:${config.PORT}  (model "${AGENT_MODEL}" → ${config.CHAT_MODEL})`);
  console.log(`Open WebUI reaches it at http://host.docker.internal:${config.PORT}/v1`);
});
