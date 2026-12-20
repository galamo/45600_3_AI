/**
 * Express server:
 *  GET  /api/mcp/status → Lab 9 MCP connection status & discovered tools
 *  POST /api/chat       → runs the voice + MCP agent graph, answers as SSE
 *                         (node / transcript / tool / token / audio / done / error)
 *  GET  /api/tts/:id    → streams the reply as MP3 while OpenRouter generates it (cached after first play)
 *  POST /api/tts        → { text } → { url } (the "Read aloud" button on any message)
 *  static public/       → the voice chat UI
 *  /v1/*                → OpenAI-compatible API
 */
import express, { type Response } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config, speak } from "./openrouter.js";
import { graph, queueSpeech, ttsQueue } from "./graph.js";
import { getMcpStatus } from "./mcp.js";
import { registerOpenAI } from "./openai.js";

const app = express();
app.use(express.json({ limit: "25mb" })); // recorded audio arrives as base64 inside JSON
registerOpenAI(app);
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public")));

/** MediaRecorder mime type → format name the transcription API expects. */
function audioFormat(mime: string): string {
  if (mime.includes("webm")) return "webm";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("mp4") || mime.includes("m4a") || mime.includes("aac")) return "m4a";
  if (mime.includes("wav")) return "wav";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  return "webm";
}

function sse(res: Response, event: string, data: unknown) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

app.get("/api/mcp/status", async (_req, res) => {
  res.json(await getMcpStatus());
});

app.post("/api/chat", async (req, res) => {
  const { threadId, text, audio, mimeType, voice } = req.body ?? {};
  if (typeof threadId !== "string" || (!text?.trim() && !audio)) {
    res.status(400).json({ error: "threadId and text or audio are required" });
    return;
  }

  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
  const started = Date.now();

  try {
    const stream = await graph.stream(
      {
        text: text?.trim() || null,
        audio: audio || null,
        audioFormat: audio ? audioFormat(String(mimeType ?? "")) : null,
        voice: Boolean(voice),
        transcript: null,
        audioUrl: null,
        lastTools: [],
      },
      { configurable: { thread_id: threadId }, streamMode: ["updates", "messages"] },
    );

    for await (const [mode, chunk] of stream) {
      if (mode === "messages") {
        // [AIMessageChunk, metadata] — stream tokens from the "agent" node
        const [msg, meta] = chunk as [{ content: unknown }, { langgraph_node?: string }];
        if (meta.langgraph_node === "agent" && typeof msg.content === "string" && msg.content) {
          sse(res, "token", msg.content);
        }
      } else {
        // { nodeName: partialState } after each node finishes
        for (const [node, update] of Object.entries(chunk as Record<string, Record<string, unknown>>)) {
          sse(res, "node", { node, ms: Date.now() - started });
          if (node === "transcribe") sse(res, "transcript", update.transcript);
          if (node === "tools" && Array.isArray(update.lastTools)) {
            for (const name of update.lastTools) sse(res, "tool", name);
          }
          if (node === "speak" && update.audioUrl) sse(res, "audio", update.audioUrl);
        }
      }
    }
    sse(res, "done", { ms: Date.now() - started });
  } catch (err) {
    sse(res, "error", (err as Error).message);
  }
  res.end();
});

/** Finished MP3s (so replays / downloads don't pay for TTS twice) and in-flight generations. */
const audioCache = new Map<string, Buffer | Promise<Buffer>>();

app.get("/api/tts/:id", async (req, res) => {
  const id = req.params.id;
  res.setHeader("Content-Type", "audio/mpeg");
  if (req.query.download) res.setHeader("Content-Disposition", `attachment; filename="reply-${id.slice(0, 8)}.mp3"`);

  const cached = audioCache.get(id);
  if (cached) {
    try {
      res.end(await cached);
    } catch {
      res.status(502).end();
    }
    return;
  }

  const text = ttsQueue.get(id);
  if (!text) {
    res.status(404).end();
    return;
  }

  // First request: pipe the bytes to the browser as they arrive, and keep a copy.
  let finish!: (b: Buffer) => void;
  let fail!: (e: unknown) => void;
  const done = new Promise<Buffer>((ok, ko) => ((finish = ok), (fail = ko)));
  done.catch(() => audioCache.delete(id));
  audioCache.set(id, done);

  try {
    const upstream = await speak(text);
    const parts: Buffer[] = [];
    for await (const chunk of upstream.body as unknown as AsyncIterable<Uint8Array>) {
      const buf = Buffer.from(chunk);
      parts.push(buf);
      if (!res.destroyed) res.write(buf);
    }
    const mp3 = Buffer.concat(parts);
    audioCache.set(id, mp3);
    ttsQueue.delete(id);
    finish(mp3);
    res.end();
  } catch (err) {
    fail(err);
    console.error(err);
    if (!res.headersSent) res.status(502);
    res.end();
  }
});

app.post("/api/tts", (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text) {
    res.status(400).json({ error: "text is required" });
    return;
  }
  res.json({ url: queueSpeech(text) });
});

app.listen(config.PORT, () => {
  console.log(`Lab 19 ticket voice agent → http://localhost:${config.PORT}`);
  console.log(`chat=${config.CHAT_MODEL}  stt=${config.STT_MODEL}  tts=${config.TTS_MODEL} (${config.TTS_VOICE})`);
  console.log(`mcp=${config.MCP_URL}`);
});
