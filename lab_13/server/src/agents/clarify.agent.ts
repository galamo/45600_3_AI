import { createAgent } from "langchain";
import { loggingMiddleware } from "../middleware/logging.js";
import { agentModel } from "../models.js";

// No tools: it only asks one clarifying question, so the next message can be routed.
export const clarifyAgent = createAgent({
  name: "clarify",
  model: agentModel,
  tools: [],
  middleware: [loggingMiddleware("clarify")],
  systemPrompt: `You are the front desk of an electronics web shop's support chat.
The user's last message could not be routed to billing (payments, invoices, refunds) or shipping (products, orders, deliveries).

Reply with ONE short, friendly question that lets them choose, for example:
"Sorry to hear that! Is it about a payment or a delivery?"
If the message is a greeting or small talk, greet back and say you can help with payments, refunds, orders and deliveries.
Never answer billing or shipping questions yourself.`,
});
