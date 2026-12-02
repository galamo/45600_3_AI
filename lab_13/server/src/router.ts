// Router: a cheap Gemini call with structured output picks billing | shipping | unclear.
import type { BaseMessage } from "@langchain/core/messages";
import { z } from "zod";
import { env } from "./env.js";
import { logEvent } from "./log.js";
import { routerModel } from "./models.js";

export const RouteSchema = z.object({
  route: z.enum(["billing", "shipping", "unclear"]),
});
export type Route = z.infer<typeof RouteSchema>["route"];

const router = routerModel.withStructuredOutput(RouteSchema, { name: "route" });

const ROUTER_PROMPT = `You route messages in an electronics shop's support chat.
Pick the team for the user's LATEST message, using the recent conversation for context:
- billing: payments, charges, invoices, receipts, refunds, refund/bank account details, money back.
- shipping: products, prices, stock, orders, delivery, tracking, carriers, ETA.
- unclear: vague complaints ("something's wrong", "help"), greetings, or anything you can't place.
Follow-ups continue the current topic: bank details after the assistant asked for them → billing;
"a payment" / "a delivery" answering a clarifying question → billing / shipping.`;

function text(m: BaseMessage): string {
  return typeof m.content === "string"
    ? m.content
    : m.content.map((b) => (b.type === "text" ? String((b as { text?: string }).text ?? "") : "")).join("");
}

export async function routeMessages(messages: BaseMessage[]): Promise<Route> {
  // Only user/assistant text from the last few turns. Tool calls and results are noise here.
  const transcript = messages
    .filter((m) => (m.getType() === "human" || m.getType() === "ai") && text(m).trim())
    .slice(-6)
    .map((m) => `${m.getType() === "human" ? "User" : "Assistant"}: ${text(m).slice(0, 500)}`)
    .join("\n");

  const t = performance.now();
  const { route } = await router.invoke([
    { role: "system", content: ROUTER_PROMPT },
    { role: "user", content: `Conversation:\n${transcript}\n\nRoute the latest User message.` },
  ]);
  logEvent({ node: "router", kind: "model", label: env.ROUTER_MODEL, result: route, ms: performance.now() - t });
  return route;
}
