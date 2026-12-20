/**
 * OpenAI-compatible routes for Open WebUI:
 *  GET  /v1/models
 *  POST /v1/chat/completions        → the pricing graph (typed turns)
 *  POST /v1/audio/transcriptions    → the same speech-to-text call as the mic button
 *  POST /v1/audio/speech            → the same text-to-speech call as voice replies
 *
 * Open WebUI transcribes first, sends the text here, then speaks the reply itself.
 */
import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import multer from "multer";
import { AIMessage, HumanMessage } from "@langchain/core/messages";
import { speak, transcribe } from "./openrouter.js";
import { graph } from "./graph.js";

/** Shown in Open WebUI. The graph still calls CHAT_MODEL. */
export const AGENT_MODEL = "lab17-pricing";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

type Incoming = { role?: string; content?: unknown };

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (part && typeof part === "object" && "text" in part ? String(part.text ?? "") : ""))
    .join("");
}

function audioFormat(mime: string, filename = ""): string {
  const hint = `${mime} ${filename}`.toLowerCase();
  if (hint.includes("webm")) return "webm";
  if (hint.includes("ogg")) return "ogg";
  if (hint.includes("mp4") || hint.includes("m4a") || hint.includes("aac")) return "m4a";
  if (hint.includes("wav")) return "wav";
  if (hint.includes("mpeg") || hint.includes("mp3")) return "mp3";
  return "webm";
}

function questionFrom(messages: Incoming[]): { prior: (HumanMessage | AIMessage)[]; question: string } {
  const turns = messages.filter((m) => m.role === "user" || m.role === "assistant");
  const last = turns.at(-1);
  const question = textOf(last?.content).trim();
  if (!last || last.role !== "user" || !question) {
    throw Object.assign(new Error("A user message is required"), { status: 400 });
  }
  const prior = turns.slice(0, -1).map((m) => {
    const text = textOf(m.content);
    return m.role === "user" ? new HumanMessage(text) : new AIMessage(text);
  });
  return { prior, question };
}

function chunk(id: string, created: number, delta: Record<string, string>, finish: string | null) {
  return {
    id,
    object: "chat.completion.chunk",
    created,
    model: AGENT_MODEL,
    choices: [{ index: 0, delta, finish_reason: finish }],
  };
}

async function collectReply(prior: (HumanMessage | AIMessage)[], question: string, onToken?: (token: string) => void) {
  let answer = "";
  const stream = await graph.stream(
    {
      messages: prior,
      text: question,
      audio: null,
      audioFormat: null,
      voice: false,
      transcript: null,
      englishText: null,
      hebrewReply: null,
      audioUrl: null,
      pricing: [],
    },
    { configurable: { thread_id: randomUUID() }, streamMode: ["messages"] },
  );
  for await (const [mode, packet] of stream) {
    if (mode !== "messages") continue;
    const [msg, meta] = packet as [{ content: unknown }, { langgraph_node?: string }];
    if (meta.langgraph_node === "translate_out" && typeof msg.content === "string" && msg.content) {
      answer += msg.content;
      onToken?.(msg.content);
    }
  }
  return answer;
}

export function registerOpenAI(app: Express) {
  app.get("/v1/models", (_req, res) => {
    res.json({
      object: "list",
      data: [{ id: AGENT_MODEL, object: "model", created: 0, owned_by: "lab17" }],
    });
  });

  app.post("/v1/chat/completions", async (req, res) => {
    const id = `chatcmpl-${randomUUID()}`;
    const created = Math.floor(Date.now() / 1000);
    try {
      const { prior, question } = questionFrom((req.body?.messages ?? []) as Incoming[]);
      const stream = req.body?.stream === true || req.body?.stream === "true";

      if (!stream) {
        const answer = await collectReply(prior, question);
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
      res.write(`data: ${JSON.stringify(chunk(id, created, { role: "assistant" }, null))}\n\n`);
      await collectReply(prior, question, (token) => {
        res.write(`data: ${JSON.stringify(chunk(id, created, { content: token }, null))}\n\n`);
      });
      res.write(`data: ${JSON.stringify(chunk(id, created, {}, "stop"))}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    } catch (err) {
      const status = (err as { status?: number }).status ?? 500;
      const message = err instanceof Error ? err.message : "request failed";
      if (res.headersSent) {
        res.write(`data: ${JSON.stringify(chunk(id, created, { content: message }, "stop"))}\n\n`);
        res.write("data: [DONE]\n\n");
        res.end();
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
    try {
      const upstream = await speak(text);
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
}
