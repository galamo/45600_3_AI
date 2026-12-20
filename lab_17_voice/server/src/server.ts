/**
 * Express server:
 *  POST /api/chat     → runs the graph, answers as Server-Sent Events (node / transcript / token / audio / done / error)
 *  GET  /api/tts/:id  → streams the reply as MP3 while OpenRouter generates it (cached after the first play)
 *  POST /api/tts      → { text } → { url } (the "read aloud" button on any message)
 *  static public/     → the chat UI
 *  /v1/*             → OpenAI-compatible API used by the Open WebUI container
 */
import express, { type Response } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config, speak } from "./openrouter.js";
import { graph, queueSpeech, ttsQueue } from "./graph.js";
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
        englishText: null,
        hebrewReply: null,
        audioUrl: null,
      },
      { configurable: { thread_id: threadId }, streamMode: ["updates", "messages"] },
    );

    for await (const [mode, chunk] of stream) {
      if (mode === "messages") {
        // [AIMessageChunk, metadata] — one per LLM token, only from the "translate_out" node
        const [msg, meta] = chunk as [{ content: unknown }, { langgraph_node?: string }];
        if (meta.langgraph_node === "translate_out" && typeof msg.content === "string" && msg.content) {
          sse(res, "token", msg.content);
        }
      } else {
        // { nodeName: partialState } after each node finishes
        for (const [node, update] of Object.entries(chunk as Record<string, Record<string, unknown>>)) {
          sse(res, "node", { node, ms: Date.now() - started });
          if (node === "transcribe") sse(res, "transcript", update.transcript);
          if (node === "speak") sse(res, "audio", update.audioUrl);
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

function logAudioCache(op: string) {
  const entries = [...audioCache.entries()].map(([key, value]) => {
    if (Buffer.isBuffer(value)) {
      const preview = value.subarray(0, 12).toString("hex");
      return `${key.slice(0, 8)} → Buffer(${value.length}) ${preview}`;
    }
    return `${key.slice(0, 8)} → Promise`;
  });
  console.log(`[audioCache] ${op}  size=${audioCache.size}`);
  console.log(`  keys: ${[...audioCache.keys()].map((k) => k.slice(0, 8)).join(", ") || "(empty)"}`);
  console.log(`  values: ${entries.slice(0, 5).join(" | ") || "(empty)"}`);
}

app.get("/api/tts/:id", async (req, res) => {
  const id = req.params.id;
  res.setHeader("Content-Type", "audio/mpeg");
  if (req.query.download) res.setHeader("Content-Disposition", `attachment; filename="reply-${id.slice(0, 8)}.mp3"`);

  const cached = audioCache.get(id);
  logAudioCache(`get ${id.slice(0, 8)} → ${cached ? "hit" : "miss"}`);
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
  done.catch(() => {
    audioCache.delete(id);
    logAudioCache(`delete ${id.slice(0, 8)}`);
  });
  audioCache.set(id, done);
  logAudioCache(`set ${id.slice(0, 8)} Promise`);

  try {
    const upstream = await speak(text);
    const parts: Buffer[] = [];
    for await (const chunk of upstream.body as unknown as AsyncIterable<Uint8Array>) {
      const buf = Buffer.from(chunk);
      parts.push(buf);
      if (!res.destroyed) res.write(buf); // the <audio> element can start playing from the first frames
    }
    const mp3 = Buffer.concat(parts);
    audioCache.set(id, mp3);
    logAudioCache(`set ${id.slice(0, 8)} Buffer(${mp3.length})`);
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
  console.log(`Lab 17 voice chat → http://localhost:${config.PORT}`);
  console.log(`chat=${config.CHAT_MODEL}  stt=${config.STT_MODEL}  tts=${config.TTS_MODEL} (${config.TTS_VOICE})`);
});
