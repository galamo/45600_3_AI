/**
 * Agent runtime — the one place agents are built and invoked.
 *
 * Every agent is a LangChain v1 `createAgent` (a LangGraph ReAct loop under the hood) with the
 * same production middleware stack:
 *   • modelCallLimitMiddleware — caps LLM calls per run (cost + runaway-loop protection)
 *   • toolCallLimitMiddleware  — caps tool calls per run
 *   • modelRetryMiddleware     — retries transient provider errors with backoff
 */
import {
  createAgent,
  modelCallLimitMiddleware,
  modelRetryMiddleware,
  providerStrategy,
  toolCallLimitMiddleware,
  toolStrategy,
} from "langchain";
import type { z } from "zod";
import type { BaseMessage } from "@langchain/core/messages";
import type { DynamicStructuredTool } from "@langchain/core/tools";
import { createChatModel } from "../lib/llm.js";
import { createLogger, type FlowLogger } from "../lib/logger.js";
import { currentContext, markAgentUsed, recordEvent } from "../lib/request-context.js";
import type { AgentName } from "../types.js";

const AGENT_LOG: Record<AgentName, FlowLogger> = {
  supervisor: createLogger("Supervisor", "magenta"),
  docs_agent: createLogger("Docs Agent", "green"),
  sql_agent: createLogger("SQL Agent", "blue"),
  diagram_agent: createLogger("Diagram Agent", "cyan"),
  reranker_agent: createLogger("Reranker", "yellow"),
};

export interface AgentSpec {
  name: AgentName;
  model: string;
  temperature?: number;
  systemPrompt: string;
  tools: DynamicStructuredTool[];
  /** max LLM calls in one run */
  maxModelCalls: number;
  /** max tool calls in one run */
  maxToolCalls: number;
  /** Optional Zod schema → the agent must finish with a validated structured response. */
  responseFormat?: z.ZodObject;
}

export function buildAgent(spec: AgentSpec) {
  const hasTools = spec.tools.length > 0;
  // Tool-less structured agents (e.g. reranker): providerStrategy uses native JSON schema —
  // no synthetic tool call. toolStrategy + toolCallLimitMiddleware(afterModel) can dual-write
  // the jumpTo channel and throw INVALID_CONCURRENT_GRAPH_UPDATE (langchainjs#10175 / #12127).
  const responseFormat = spec.responseFormat
    ? hasTools
      ? toolStrategy(spec.responseFormat)
      : providerStrategy(spec.responseFormat)
    : undefined;

  return createAgent({
    name: spec.name,
    model: createChatModel(spec.model, spec.temperature ?? 0),
    tools: spec.tools,
    systemPrompt: spec.systemPrompt,
    ...(responseFormat ? { responseFormat } : {}),
    middleware: [
      modelCallLimitMiddleware({ runLimit: spec.maxModelCalls, exitBehavior: "end" }),
      ...(hasTools && spec.maxToolCalls > 0
        ? [toolCallLimitMiddleware({ runLimit: spec.maxToolCalls, exitBehavior: "continue" })]
        : []),
      modelRetryMiddleware({ maxRetries: 2 }),
    ],
  });
}

type BuiltAgent = ReturnType<typeof buildAgent>;

/** Text of the last AI message (content may be a string or an array of content blocks). */
export function finalText(messages: BaseMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!;
    if (m.getType() !== "ai") continue;
    const text = typeof m.content === "string"
      ? m.content
      : m.content.map((b) => (typeof b === "string" ? b : b.type === "text" ? String((b as { text?: string }).text ?? "") : "")).join("");
    if (text.trim()) return text.trim();
  }
  return "";
}

export interface AgentRun {
  text: string;
  /** Present when the agent was built with a responseFormat. */
  structured?: unknown;
}

/** Invokes an agent with tracing, cancellation (client disconnect / timeout) and a recursion cap. */
export async function invokeAgent(name: AgentName, agent: BuiltAgent, messages: BaseMessage[], detail?: string): Promise<AgentRun> {
  const ctx = currentContext();
  const log = AGENT_LOG[name];
  const flowStarted = log.start(detail ?? `${messages.length} message(s)`);
  const started = Date.now();
  markAgentUsed(name);
  recordEvent({ kind: "agent_start", agent: name, detail });
  try {
    const result = await log.time("createAgent invoke", () =>
      agent.invoke({ messages }, { recursionLimit: 30, signal: ctx?.signal })
    );
    const text = finalText(result.messages as BaseMessage[]);
    recordEvent({ kind: "agent_end", agent: name, status: "ok", durationMs: Date.now() - started });
    log.end(flowStarted, text || "(empty)");
    return { text, structured: (result as { structuredResponse?: unknown }).structuredResponse };
  } catch (err) {
    const message = err instanceof Error ? err.message.slice(0, 160) : String(err);
    recordEvent({
      kind: "agent_end",
      agent: name,
      status: "error",
      detail: message,
      durationMs: Date.now() - started,
    });
    log.error(message);
    log.end(flowStarted, "error");
    throw err;
  }
}
