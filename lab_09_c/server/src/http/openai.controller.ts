/**
 * OpenAI-compatible endpoints, so Open WebUI (webui-client/) can use this lab as a "model".
 *   GET  /v1/models            → the one model: the guarded supervisor graph
 *   POST /v1/chat/completions  → runs the same graph as /api/chat (stream or JSON)
 *
 * These sit next to /api/chat and /api/chat/stream, which the React client still uses. Both paths
 * go through `execute()`, so guardrails, tracing, timeouts and logging are the same.
 *
 * Mapping:
 *   messages[]  → the last user message becomes `message`, earlier user/assistant turns become
 *                 `history` (system messages from Open WebUI are ignored: our prompts are fixed).
 *   stream=true → trace events stream live as `reasoning_content` (Open WebUI shows them in a
 *                 collapsible "Thinking" section), then the answer as `content`.
 */
import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import { createContext } from "../lib/request-context.js";
import { logger } from "../lib/logger.js";
import type { ChatTurn, TraceEvent } from "../types.js";
import { buildAbort, execute } from "./chat.controller.js";
import type { ChatResponse } from "./schemas.js";

export const AGENT_MODEL_ID = "lab09c-agent";

const MAX_TURN_CHARS = 8000;
const MAX_HISTORY_MESSAGES = 40;

const OpenAIChatSchema = z.object({
  model: z.string().optional(),
  stream: z.boolean().optional(),
  messages: z.array(z.object({ role: z.string(), content: z.unknown() })).min(1).max(500),
});

class OpenAIError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

/** OpenAI content is a string or an array of parts; keep the text parts. */
function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((p) => (p && typeof p === "object" && (p as { type?: string }).type === "text" ? String((p as { text?: unknown }).text ?? "") : ""))
    .join("");
}

/** Drop reasoning blocks a client may echo back inside earlier assistant turns. */
function stripReasoning(text: string): string {
  return text
    .replace(/<details[^>]*type="reasoning"[^>]*>[\s\S]*?<\/details>/g, "")
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .trim();
}

function toChatInput(body: unknown): { message: string; history: ChatTurn[]; stream: boolean } {
  const parsed = OpenAIChatSchema.safeParse(body);
  if (!parsed.success) throw new OpenAIError(400, "Invalid body: expected { model, messages: [{ role, content }], stream? }");

  const turns = parsed.data.messages
    .filter((m): m is { role: "user" | "assistant"; content: unknown } => m.role === "user" || m.role === "assistant")
    .map((m) => ({ role: m.role, content: m.role === "assistant" ? stripReasoning(textOf(m.content)) : textOf(m.content) }));

  const last = turns.pop();
  if (!last || last.role !== "user") throw new OpenAIError(400, "The last message must be a user message.");

  const history = turns
    .filter((t) => t.content.trim())
    .slice(-MAX_HISTORY_MESSAGES)
    .map((t) => ({ role: t.role, content: t.content.slice(0, MAX_TURN_CHARS) }));

  // The question is passed whole: the input guard turns too-long or empty input into a friendly refusal.
  return { message: last.content, history, stream: parsed.data.stream === true };
}

function traceLine(e: TraceEvent): string {
  const who = e.agent === "graph" ? "graph" : e.agent;
  const what =
    e.kind === "guard" ? `guard ${e.name ?? ""}` :
    e.kind === "agent_start" ? "started" :
    e.kind === "agent_end" ? "finished" :
    e.kind === "tool_start" ? `→ ${e.name ?? "tool"}` :
    `← ${e.name ?? "tool"}`;
  const status = e.status && e.status !== "ok" ? ` [${e.status}]` : "";
  const ms = e.durationMs != null ? ` (${e.durationMs}ms)` : "";
  const detail = e.detail ? ` — ${e.detail}` : "";
  return `- **${who}** ${what}${status}${ms}${detail}\n`;
}

/** Sources and SQL are separate fields for the React client; Open WebUI only shows text, so append them. */
function toMarkdown(r: ChatResponse): string {
  let out = r.answer;
  const ok = r.sql.filter((s) => !s.error);
  if (ok.length) {
    out += "\n\n<details>\n<summary>SQL</summary>\n\n";
    for (const s of ok) out += "```sql\n" + s.query + "\n```\n" + `${s.rowCount ?? 0} row(s)${s.truncated ? " (truncated)" : ""}\n\n`;
    out += "</details>";
  }
  if (r.sources.length) {
    const names = [...new Set(r.sources.map((s) => s.source))];
    out += `\n\n**Sources:** ${names.join(", ")}`;
  }
  return out;
}

const chunk = (id: string, created: number, delta: Record<string, string>, finish: string | null = null) => ({
  id,
  object: "chat.completion.chunk",
  created,
  model: AGENT_MODEL_ID,
  choices: [{ index: 0, delta, finish_reason: finish }],
});

export function listModels(_req: Request, res: Response): void {
  res.json({ object: "list", data: [{ id: AGENT_MODEL_ID, object: "model", created: 0, owned_by: "lab09c" }] });
}

export async function chatCompletions(req: Request, res: Response): Promise<void> {
  let input: ReturnType<typeof toChatInput>;
  try {
    input = toChatInput(req.body);
  } catch (err) {
    const status = err instanceof OpenAIError ? err.status : 400;
    res.status(status).json({ error: { message: (err as Error).message, type: "invalid_request_error" } });
    return;
  }

  const id = `chatcmpl-${randomUUID()}`;
  const created = Math.floor(Date.now() / 1000);
  const { controller, dispose } = buildAbort(res);

  if (!input.stream) {
    try {
      const ctx = createContext(res.locals.requestId as string, { signal: controller.signal });
      const result = await execute(ctx, input.message, input.history);
      res.json({
        id,
        object: "chat.completion",
        created,
        model: AGENT_MODEL_ID,
        choices: [{ index: 0, message: { role: "assistant", content: toMarkdown(result) }, finish_reason: "stop" }],
      });
    } catch (err) {
      logger.error("openai chat failed", { error: err instanceof Error ? err.message : String(err) });
      if (!res.headersSent) res.status(500).json({ error: { message: "Internal error. Please try again.", type: "server_error" } });
    } finally {
      dispose();
    }
    return;
  }

  res.status(200).set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  const send = (data: unknown) => res.write(`data: ${JSON.stringify(data)}\n\n`);
  const heartbeat = setInterval(() => res.write(": ping\n\n"), 15_000);

  try {
    send(chunk(id, created, { role: "assistant" }));
    const ctx = createContext(res.locals.requestId as string, {
      signal: controller.signal,
      onEvent: (e) => send(chunk(id, created, { reasoning_content: traceLine(e) })),
    });
    const result = await execute(ctx, input.message, input.history);
    send(chunk(id, created, { content: toMarkdown(result) }));
    send(chunk(id, created, {}, "stop"));
  } catch (err) {
    logger.error("openai chat stream failed", { error: err instanceof Error ? err.message : String(err) });
    if (!res.writableEnded) send(chunk(id, created, { content: "\n\nSomething went wrong while answering. Please try again." }, "stop"));
  } finally {
    clearInterval(heartbeat);
    dispose();
    if (!res.writableEnded) res.end("data: [DONE]\n\n");
  }
}
