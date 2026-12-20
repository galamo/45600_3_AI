/**
 * Lab 21 server: an OpenAI-compatible API for Open WebUI plus a Socket.IO feed for the live UI.
 *
 *  GET  /                          → the live language monitor (public/index.html)
 *  GET  /health                    → liveness check
 *  GET  /v1/models                 → the one "model" Open WebUI lists: the detector agent
 *  POST /v1/chat/completions       → runs the graph; streams its sentence as OpenAI SSE chunks
 *  POST /v1/audio/transcriptions   → voice in: elevenlabs/scribe-v2 (OpenRouter) transcribes the
 *                                    recording and detects its language
 *  POST /v1/audio/speech           → voice out (read aloud / call mode)
 *
 * Socket.IO events sent to every connected monitor:
 *  state            { language }                       on connect: the current language
 *  transcript       { text, languageCode, confidence, model }   what speech-to-text heard
 *  detecting        { chatId, text }                   a run started
 *  detected         { chatId, language, previous, changed }   every run
 *  language_changed { chatId, from, to }               only when the language changes
 *  token            { chatId, token }                  the agent's sentence, streamed
 *  done             { chatId, answer }                 a run finished
 */
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import express, { type Request, type Response } from "express";
import multer from "multer";
import { Server as SocketServer } from "socket.io";
import { config } from "./config.js";
import { audioFormat, speak, transcribe } from "./audio.js";
import { type GraphEvent, type Language, graph } from "./graph.js";
import { scribeDetect } from "./scribe.js";

const AGENT_MODEL = "lab21-language-detector";

const app = express();
const http = createServer(app);
const io = new SocketServer(http);

app.use(express.json({ limit: "10mb" }));
app.use((req, _res, next) => {
  if (req.path.startsWith("/v1")) console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
  next();
});
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

/** The last language detected in any chat, so a monitor that connects late starts in the right state. */
let current: Language | null = null;

io.on("connection", (socket) => socket.emit("state", { language: current }));

/**
 * Open WebUI first sends the recording to /v1/audio/transcriptions, then sends the returned text to
 * /v1/chat/completions. This map links the two: transcript text → the language Scribe heard.
 */
const heard = new Map<string, { code: string; confidence: number | null; at: number }>();
const HEARD_TTL_MS = 10 * 60 * 1000;
const keyOf = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

function rememberHeard(text: string, code: string, confidence: number | null) {
  const now = Date.now();
  for (const [k, v] of heard) if (now - v.at > HEARD_TTL_MS) heard.delete(k);
  heard.set(keyOf(text), { code, confidence, at: now });
}

/** OpenAI content is a string or an array of parts; keep the text parts. */
function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (part && typeof part === "object" && "text" in part ? String(part.text ?? "") : ""))
    .join("");
}

/** Only the latest user message matters: the agent detects the language of what was just said. */
function lastUserText(messages: unknown): string {
  const list = Array.isArray(messages) ? (messages as { role?: string; content?: unknown }[]) : [];
  const last = list.at(-1);
  const text = last?.role === "user" ? textOf(last.content).trim() : "";
  if (!text) throw Object.assign(new Error("A user message is required"), { status: 400 });
  return text;
}

/** Open WebUI sends the chat id when ENABLE_FORWARD_USER_INFO_HEADERS is on (see compose.yaml). */
function chatIdOf(req: Request): string {
  const header = req.header("x-openwebui-chat-id") ?? req.header("x-chat-id");
  return header?.trim() || "default";
}

/** Run the graph for one utterance. Streams tokens to onToken and every event to the sockets. */
async function runAgent(chatId: string, text: string, onToken?: (token: string) => void): Promise<string> {
  // null for typed text, or when the user edited the transcript before sending it
  const match = heard.get(keyOf(text));
  const heardLang = match ? { code: match.code, confidence: match.confidence } : null;
  io.emit("detecting", { chatId, text, source: heardLang ? "scribe" : "llm" });
  let answer = "";
  const stream = await graph.stream(
    { text, heard: heardLang },
    { configurable: { thread_id: chatId }, streamMode: ["messages", "custom"] },
  );
  for await (const [mode, payload] of stream) {
    if (mode === "custom") {
      const event = payload as GraphEvent;
      if (event.type === "detected") {
        const { name, code, confidence, source } = event.language;
        console.log(`  ${chatId}: ${name} (${code}) via ${source}${confidence === null ? "" : ` ${Math.round(confidence * 100)}%`}`);
        if (event.language.code !== "und") current = event.language;
        io.emit("detected", { chatId, ...event });
      } else if (event.type === "language_changed") {
        console.log(`  ${chatId}: language changed ${event.from?.code ?? "∅"} → ${event.to.code}`);
        io.emit("language_changed", { chatId, from: event.from, to: event.to });
      }
      continue;
    }
    const [msg, meta] = payload as [{ content: unknown }, { langgraph_node?: string }];
    // Only the respond node's text: the detect node's structured-output call is not shown.
    if (meta.langgraph_node === "respond" && typeof msg.content === "string" && msg.content) {
      answer += msg.content;
      onToken?.(msg.content);
      io.emit("token", { chatId, token: msg.content });
    }
  }
  io.emit("done", { chatId, answer });
  return answer;
}

function chunk(id: string, created: number, delta: Record<string, string>, finish: string | null) {
  return { id, object: "chat.completion.chunk", created, model: AGENT_MODEL, choices: [{ index: 0, delta, finish_reason: finish }] };
}

app.get("/health", (_req, res) => {
  res.json({ ok: true, model: AGENT_MODEL, chatModel: config.CHAT_MODEL, language: current?.code ?? null });
});

app.get("/v1/models", (_req, res) => {
  res.json({ object: "list", data: [{ id: AGENT_MODEL, object: "model", created: 0, owned_by: "lab21" }] });
});

app.post("/v1/chat/completions", async (req, res) => {
  const id = `chatcmpl-${randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  try {
    const text = lastUserText(req.body?.messages);
    const chatId = chatIdOf(req);

    if (req.body?.stream !== true) {
      const answer = await runAgent(chatId, text);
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
    await runAgent(chatId, text, (token) => send(chunk(id, created, { content: token }, null)));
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
    const audio = file.buffer.toString("base64");
    const format = audioFormat(file.mimetype, file.originalname);
    try {
      const result = await scribeDetect(audio, format);
      const pct = result.confidence === null ? "" : ` ${Math.round(result.confidence * 100)}%`;
      console.log(`  heard (${config.SCRIBE_MODEL}, ${result.languageCode ?? "?"}${pct}): ${result.text}`);
      if (result.text && result.languageCode) rememberHeard(result.text, result.languageCode, result.confidence);
      io.emit("transcript", { ...result, model: config.SCRIBE_MODEL });
      res.json({ text: result.text });
      return;
    } catch (err) {
      // Keep voice working: plain transcription, and the LLM detects the language from the text.
      console.error(`  ${config.SCRIBE_MODEL} failed, using ${config.STT_MODEL}:`, err instanceof Error ? err.message : err);
    }
    const text = await transcribe(audio, format);
    console.log(`  heard (${config.STT_MODEL}, no language): ${text}`);
    io.emit("transcript", { text, languageCode: null, confidence: null, model: config.STT_MODEL });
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

http.listen(config.PORT, () => {
  console.log(`Lab 21 agent on http://localhost:${config.PORT}  (model "${AGENT_MODEL}" → ${config.CHAT_MODEL})`);
  console.log(`Live language monitor: http://localhost:${config.PORT}/`);
  console.log(`Language detection: ${config.SCRIBE_MODEL} for recordings, ${config.CHAT_MODEL} for typed text (both via OpenRouter)`);
  console.log(`Open WebUI reaches it at http://host.docker.internal:${config.PORT}/v1`);
});
