// Console logging with timing, plus a per-request trace that is returned to the UI.
//
//   12:01:03.221 router      model google/gemini-2.5-flash-lite  -> billing        312ms
//
// AsyncLocalStorage carries the trace through the graph, agents and tools of one request,
// so nothing has to pass it around explicitly.
import { AsyncLocalStorage } from "node:async_hooks";

export interface TraceEvent {
  at: string;
  node: string;
  kind: "node" | "model" | "tool" | "pause" | "request";
  label: string;
  result: string;
  ms?: number;
}

interface RequestTrace {
  events: TraceEvent[];
  timers: Map<string, number>;
}

const store = new AsyncLocalStorage<RequestTrace>();

export function withTrace<T>(fn: () => Promise<T>): Promise<{ result: T; trace: TraceEvent[] }> {
  const ctx: RequestTrace = { events: [], timers: new Map() };
  return store.run(ctx, async () => ({ result: await fn(), trace: ctx.events }));
}

/** Per-request stopwatch (e.g. how long an agent node ran). undefined if never started in this request. */
export function startTimer(key: string): void {
  store.getStore()?.timers.set(key, performance.now());
}
export function elapsed(key: string): number | undefined {
  const t = store.getStore()?.timers.get(key);
  return t === undefined ? undefined : performance.now() - t;
}

export function fmtMs(ms: number): string {
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`;
}

const COLORS: Record<string, string> = {
  router: "\x1b[33m", billing: "\x1b[35m", shipping: "\x1b[36m", clarify: "\x1b[34m", request: "\x1b[32m",
};

export function logEvent(e: Omit<TraceEvent, "at">): void {
  const at = new Date().toISOString().slice(11, 23);
  store.getStore()?.events.push({ at, ...e });
  const color = COLORS[e.node] ?? "\x1b[90m";
  const head = `${e.kind === "node" || e.kind === "request" ? "" : e.kind + " "}${e.label}`;
  const line = `${at} ${color}${e.node.padEnd(11)}\x1b[0m ${head.padEnd(44)} -> ${e.result.padEnd(16)} ${
    e.ms === undefined ? "" : fmtMs(e.ms)
  }`;
  console.log(line.trimEnd());
}

/** Short, single-line summary of a value for logs ("3 rows", "{...}", text…). */
export function summarize(value: unknown, max = 60): string {
  let v = value;
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { /* plain text */ }
  }
  if (Array.isArray(v)) return `${v.length} row${v.length === 1 ? "" : "s"}`;
  const s = typeof v === "string" ? v : JSON.stringify(v);
  const one = (s ?? "").replace(/\s+/g, " ").trim();
  return one.length > max ? one.slice(0, max - 1) + "…" : one;
}
