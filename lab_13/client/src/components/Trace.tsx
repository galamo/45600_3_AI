import type { TraceEvent } from "../api";

const fmt = (ms?: number) => (ms === undefined ? "" : ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`);

/** The chain of steps behind one reply: router → agent → model/tool calls, with timing. */
export function Trace({ events }: { events: TraceEvent[] }) {
  const total = events.find((e) => e.kind === "request");
  const steps = events.filter((e) => e.kind !== "request" && e.label !== "agent start");
  const path = [...new Set(steps.map((e) => e.node))].join(" → ");

  return (
    <details className="trace">
      <summary>
        <span>{path || "trace"}</span>
        <span className="muted">· {steps.length} steps{total ? ` · ${total.result}` : ""}</span>
      </summary>
      <ol>
        {steps.map((e, i) => (
          <li key={i} className={`k-${e.kind}`}>
            <span className="t">{e.at}</span>
            <span className={`node r-${e.node}`}>{e.node}</span>
            <span className="kind">{e.kind}</span>
            <span className="label">{e.label}</span>
            <span className="result">→ {e.result}</span>
            <span className="ms">{fmt(e.ms)}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}
