// One chat turn: run the graph for the user's thread, then read the reply and any pending refund.
import { HumanMessage, type BaseMessage } from "@langchain/core/messages";
import { Command } from "@langchain/langgraph";
import type { HITLRequest, HITLResponse } from "langchain";
import { pool } from "./db.js";
import { graph } from "./graph.js";
import { fmtMs, logEvent, withTrace, type TraceEvent } from "./log.js";

export interface PendingRefund {
  paymentId: number;
  reason: string;
  amount: number | null;
  product: string | null;
  method: string | null;
}

export interface TurnResult {
  reply: string;
  route: string | null;
  trace: TraceEvent[];
  pendingRefund: PendingRefund | null;
}

const configFor = (userId: number) => ({
  configurable: { thread_id: String(userId), userId },
  recursionLimit: 40,
});

function textOf(m: BaseMessage): string {
  return typeof m.content === "string"
    ? m.content
    : m.content.map((b) => (b.type === "text" ? String((b as { text?: string }).text ?? "") : "")).join("");
}

/** The HITL interrupt waiting on this thread, if any (raised inside the billing agent subgraph). */
async function pendingInterrupt(userId: number): Promise<HITLRequest | null> {
  const state = await graph.getState(configFor(userId));
  for (const task of state.tasks) {
    for (const i of task.interrupts) {
      const value = i.value as HITLRequest | undefined;
      if (value?.actionRequests?.length) return value;
    }
  }
  return null;
}

/** Turns the issue_refund interrupt into what the approval card shows (looked up for this user only). */
async function toPendingRefund(userId: number, req: HITLRequest | null): Promise<PendingRefund | null> {
  const action = req?.actionRequests.find((a) => a.name === "issue_refund");
  if (!action) return null;
  const paymentId = Number(action.args.paymentId);
  const { rows } = await pool.query(
    `SELECT pay.amount, pay.method, p.name AS product
     FROM payments pay JOIN orders o ON o.id = pay.order_id JOIN products p ON p.id = o.product_id
     WHERE pay.id = $1 AND pay.user_id = $2`,
    [paymentId, userId],
  );
  return {
    paymentId,
    reason: String(action.args.reason ?? ""),
    amount: rows[0]?.amount ?? null,
    product: rows[0]?.product ?? null,
    method: rows[0]?.method ?? null,
  };
}

async function runGraph(userId: number, input: Parameters<typeof graph.invoke>[0], label: string): Promise<TurnResult> {
  const config = configFor(userId);
  const before = ((await graph.getState(config)).values.messages ?? []).length;
  const t = performance.now();

  const { trace, result } = await withTrace(async () => {
    await graph.invoke(input, config);
    const state = await graph.getState(config);
    const pending = await pendingInterrupt(userId);
    if (pending) {
      logEvent({ node: "billing", kind: "pause", label: "tool issue_refund", result: "PAUSED (waiting for approval)" });
    }
    logEvent({ node: "request", kind: "request", label: `${label} total`, result: fmtMs(performance.now() - t) });
    return { state, pending };
  });

  const newMessages: BaseMessage[] = (result.state.values.messages ?? []).slice(before);
  const lastAi = [...newMessages].reverse().find((m) => m.getType() === "ai" && textOf(m).trim());
  const pendingRefund = await toPendingRefund(userId, result.pending);

  return {
    reply: lastAi ? textOf(lastAi).trim() : pendingRefund ? "I've prepared the refund. It needs approval before it goes through." : "",
    route: result.state.values.route ?? null,
    trace,
    pendingRefund,
  };
}

export async function sendMessage(userId: number, message: string): Promise<TurnResult> {
  if (await pendingInterrupt(userId)) {
    throw Object.assign(new Error("A refund is waiting for approval. Approve or reject it first."), { status: 409 });
  }
  return runGraph(userId, { messages: [new HumanMessage(message)] }, "chat");
}

export async function resumeRefund(userId: number, decision: "approve" | "reject"): Promise<TurnResult> {
  const pending = await pendingInterrupt(userId);
  if (!pending) throw Object.assign(new Error("Nothing is waiting for approval."), { status: 409 });

  const resume: HITLResponse = {
    decisions: pending.actionRequests.map(() =>
      decision === "approve" ? { type: "approve" as const } : { type: "reject" as const, message: "The user rejected the refund." },
    ),
  };
  return runGraph(userId, new Command({ resume }), `resume (${decision})`);
}

export async function getHistory(userId: number) {
  const state = await graph.getState(configFor(userId));
  const messages = ((state.values.messages ?? []) as BaseMessage[])
    .filter((m) => (m.getType() === "human" || m.getType() === "ai") && textOf(m).trim())
    .map((m) => ({ role: m.getType() === "human" ? "user" : "assistant", content: textOf(m).trim() }));
  return { messages, pendingRefund: await toPendingRefund(userId, await pendingInterrupt(userId)) };
}
