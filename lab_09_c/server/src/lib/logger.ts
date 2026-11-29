/**
 * Dual logger for Lab 09 c:
 *   1. Structured JSON-lines (`logger`) — machine-friendly, secrets masked
 *   2. Explained flow console (`createLogger` / `banner`) — same readable style as Lab 09 b
 *
 * Flow lines carry the request id and elapsed ms from request-context (AsyncLocalStorage).
 *
 * Env:
 *   LOG_LEVEL=info|debug|warn|error
 *   NO_COLOR=1      disable ANSI colors (also off when stdout is not a TTY)
 *   FORCE_COLOR=1   force colors (e.g. inside docker compose)
 *   LOG_CHUNKS=0    hide chunk previews (the count is always shown)
 *   LOG_PREVIEW=120 characters shown per chunk / answer preview
 */
import { currentContext } from "./request-context.js";

/* ─── JSON structured logger (kept for ops / tests) ─── */

type Level = "debug" | "info" | "warn" | "error";
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const SECRET_PATTERNS: RegExp[] = [
  /sk-or-v1-[a-z0-9]{8,}/gi,
  /sk-[a-z0-9]{20,}/gi,
  /Bearer\s+[A-Za-z0-9._~+/-]+=*/g,
];

export function maskSecrets(text: string): string {
  return SECRET_PATTERNS.reduce((acc, re) => acc.replace(re, "[REDACTED]"), text);
}

let minLevel: Level = (process.env.LOG_LEVEL as Level) ?? "info";
export function setLogLevel(level: Level): void {
  minLevel = level;
}

function write(level: Level, msg: string, fields: Record<string, unknown> = {}): void {
  if (ORDER[level] < ORDER[minLevel]) return;
  const ctx = currentContext();
  const line = JSON.stringify({
    t: new Date().toISOString(),
    level,
    msg,
    ...(ctx ? { requestId: ctx.requestId } : {}),
    ...fields,
  });
  const safe = maskSecrets(line);
  (level === "error" || level === "warn" ? process.stderr : process.stdout).write(safe + "\n");
}

export const logger = {
  debug: (msg: string, f?: Record<string, unknown>) => write("debug", msg, f),
  info: (msg: string, f?: Record<string, unknown>) => write("info", msg, f),
  warn: (msg: string, f?: Record<string, unknown>) => write("warn", msg, f),
  error: (msg: string, f?: Record<string, unknown>) => write("error", msg, f),
};

export function errorFields(err: unknown): Record<string, unknown> {
  if (err instanceof Error) return { error: err.message, name: err.name, stack: err.stack?.split("\n").slice(0, 4).join(" | ") };
  return { error: String(err) };
}

/* ─── Explained flow logger (Lab 09 b style) ─── */

const useColor = Boolean(process.env.FORCE_COLOR) || (Boolean(process.stdout.isTTY) && !process.env.NO_COLOR);
const paint = (code: string) => (s: string) => (useColor ? `\x1b[${code}m${s}\x1b[0m` : String(s));

export const color = {
  bold: paint("1"),
  dim: paint("2"),
  red: paint("31"),
  green: paint("32"),
  yellow: paint("33"),
  blue: paint("34"),
  magenta: paint("35"),
  cyan: paint("36"),
  gray: paint("90"),
};

type Tint = keyof typeof color;

const WIDTH = 90;
const PREVIEW = Number(process.env.LOG_PREVIEW) || 120;
const SHOW_CHUNKS = process.env.LOG_CHUNKS !== "0";

function requestPrefix(): string {
  const ctx = currentContext();
  if (!ctx) return color.gray(`[${new Date().toISOString().slice(11, 23)}]`);
  const id = ctx.requestId.slice(0, 8);
  return color.gray(`[${id} +${String(Date.now() - ctx.startedAt).padStart(5)}ms]`);
}

/** One-line, truncated preview of any value (secrets masked). */
export function preview(value: unknown, max = PREVIEW): string {
  let s = typeof value === "string" ? value : JSON.stringify(value);
  if (s === undefined) s = String(value);
  s = maskSecrets(s.replace(/\s+/g, " ").trim());
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

function rule(char: string, label = "", paintFn: (s: string) => string = (s) => s): string {
  if (!label) return paintFn(char.repeat(WIDTH));
  const text = ` ${label} `;
  const left = Math.max(3, Math.floor((WIDTH - text.length) / 2));
  const right = Math.max(3, WIDTH - left - text.length);
  return paintFn(char.repeat(left)) + color.bold(text) + paintFn(char.repeat(right));
}

/** Big "=====" banner. lines: extra lines printed inside the banner. */
export function banner(title: string, lines: string[] = [], paintFn: (s: string) => string = color.cyan): void {
  console.log("");
  console.log(rule("=", "", paintFn));
  console.log(rule(" ", title, (s) => s));
  for (const l of lines) console.log("  " + l);
  console.log(rule("=", "", paintFn));
}

function messageText(response: { content?: unknown }): string {
  if (typeof response?.content === "string") return response.content;
  if (Array.isArray(response?.content)) {
    return (response.content as Array<{ type?: string; text?: string }>)
      .map((c) => (c.type === "text" ? c.text ?? "" : ""))
      .join("");
  }
  return "";
}

export interface FlowChunk {
  content: string;
  score?: number;
  metadata?: Record<string, unknown>;
}

export interface FlowLogger {
  start: (input?: unknown) => number;
  end: (startedAt: number, summary?: unknown) => void;
  step: (msg: string) => void;
  info: (msg: string) => void;
  success: (msg: string) => void;
  warn: (msg: string) => void;
  error: (msg: string) => void;
  detail: (label: string, value: unknown) => void;
  block: (label: string, text: string) => void;
  time: <T>(label: string, fn: () => Promise<T>) => Promise<T>;
  llm: <T extends { content?: unknown; usage_metadata?: { input_tokens?: number; output_tokens?: number } }>(
    label: string,
    model: { model?: string; modelName?: string; invoke: (messages: unknown[]) => Promise<T> },
    messages: unknown[]
  ) => Promise<T>;
  toolCall: (name: string, args?: unknown) => number;
  toolResult: (name: string, startedAt: number, result?: unknown) => void;
  chunks: (source: string, k: number, results: FlowChunk[]) => void;
}

/**
 * Create a scoped flow logger for one agent / component.
 * @param scope e.g. "Supervisor", "SQL Agent"
 */
export function createLogger(scope: string, tint: Tint = "cyan"): FlowLogger {
  const tintFn = (color[tint] as (s: string) => string) || color.cyan;
  const tag = tintFn(`[${scope}]`);
  const out = (icon: string, msg: string) => console.log(`${requestPrefix()} ${tag} ${icon} ${msg}`);
  const detail = (label: string, value: unknown) =>
    console.log(`${requestPrefix()} ${tag}     ${color.gray(label + ":")} ${typeof value === "string" ? value : preview(value)}`);

  const log: FlowLogger = {
    start(input) {
      console.log("");
      console.log(rule("-", `▶ ${scope}`, tintFn));
      if (input !== undefined) detail("input", preview(input));
      return Date.now();
    },
    end(startedAt, summary) {
      if (summary !== undefined) detail("output", preview(summary));
      console.log(rule("-", `◀ ${scope} (${Date.now() - startedAt}ms)`, tintFn));
    },
    step: (msg) => out(color.blue("→"), msg),
    info: (msg) => out(color.gray("•"), msg),
    success: (msg) => out(color.green("✔"), msg),
    warn: (msg) => out(color.yellow("⚠"), color.yellow(msg)),
    error: (msg) => out(color.red("✖"), color.red(msg)),
    detail,

    block(label, text) {
      detail(label, "");
      for (const line of String(text).split("\n")) {
        console.log(`${requestPrefix()} ${tag}       ${color.dim(maskSecrets(line))}`);
      }
    },

    async time(label, fn) {
      const t0 = Date.now();
      log.step(`${label}…`);
      try {
        const result = await fn();
        log.success(`${label} ${color.gray(`(${Date.now() - t0}ms)`)}`);
        return result;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        log.error(`${label} failed after ${Date.now() - t0}ms: ${message}`);
        throw err;
      }
    },

    async llm(label, model, messages) {
      const name = model.model || model.modelName || "model";
      const t0 = Date.now();
      out("🤖", `LLM ${color.bold(label)} ${color.gray(`[${name}]`)}…`);
      try {
        const response = await model.invoke(messages);
        const u = response.usage_metadata;
        const tokens = u ? ` · tokens in=${u.input_tokens} out=${u.output_tokens}` : "";
        log.success(`LLM ${label} ${color.gray(`(${Date.now() - t0}ms${tokens})`)}`);
        const text = messageText(response);
        if (text) detail("reply", preview(text));
        return response;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        log.error(`LLM ${label} failed after ${Date.now() - t0}ms: ${message}`);
        throw err;
      }
    },

    toolCall(name, args) {
      out("🔧", `tool call ${color.bold(name)} ${color.gray(preview(args ?? {}))}`);
      return Date.now();
    },
    toolResult(name, startedAt, result) {
      log.success(`tool ${name} returned ${color.gray(`(${Date.now() - startedAt}ms)`)} ${color.gray(preview(result ?? ""))}`);
    },

    chunks(source, k, results) {
      const n = results.length;
      const countText = color.bold(`${n} chunk${n === 1 ? "" : "s"}`);
      out("📚", `retrieved ${n ? color.green(countText) : color.yellow(countText)} from ${color.bold(source)} ${color.gray(`(k=${k})`)}`);
      if (!SHOW_CHUNKS) return;
      results.forEach((chunk, i) => {
        const meta =
          chunk.metadata && Object.keys(chunk.metadata).length ? color.magenta(preview(chunk.metadata, 60)) : "";
        const score =
          typeof chunk.score === "number" ? color.yellow(`score=${chunk.score.toFixed(4)}`) : "";
        console.log(
          `${requestPrefix()} ${tag}     ${color.gray(`#${i + 1}`)} ${score} ${meta} ${color.dim(preview(chunk.content, 80))}`
        );
      });
    },
  };
  return log;
}
