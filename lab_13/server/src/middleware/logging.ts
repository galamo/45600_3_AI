// Logs every model call, every tool call and the agent node itself, with timing.
// One middleware instance per agent so each line says which node it came from.
import { createMiddleware } from "langchain";
import { elapsed, logEvent, startTimer, summarize } from "../log.js";

export function loggingMiddleware(node: string) {
  return createMiddleware({
    name: `logging_${node}`,

    beforeAgent: () => {
      startTimer(node);
      logEvent({ node, kind: "node", label: "agent start", result: "…" });
    },

    // After a resume the agent started in an earlier request, so there is no timer to report.
    afterAgent: () => {
      logEvent({ node, kind: "node", label: "agent done", result: "reply", ms: elapsed(node) });
    },

    wrapModelCall: async (request, handler) => {
      const model = (request.model as { model?: string }).model ?? "model";
      const t = performance.now();
      const res = await handler(request);
      const calls = res.tool_calls ?? [];
      const result = calls.length ? `tool_calls: ${calls.map((c) => c.name).join(", ")}` : "answer";
      logEvent({ node, kind: "model", label: model, result, ms: performance.now() - t });
      return res;
    },

    wrapToolCall: async (request, handler) => {
      const { name, args } = request.toolCall;
      const t = performance.now();
      const res = await handler(request);
      const content = "content" in res ? res.content : "(command)";
      logEvent({
        node,
        kind: "tool",
        label: `${name} ${summarize(args, 40)}`,
        result: summarize(content, 40),
        ms: performance.now() - t,
      });
      return res;
    },
  });
}
