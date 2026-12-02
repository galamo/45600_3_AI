import { createAgent, humanInTheLoopMiddleware } from "langchain";
import { loggingMiddleware } from "../middleware/logging.js";
import { agentModel } from "../models.js";
import { billingTools } from "../tools/billing.tools.js";

export const billingAgent = createAgent({
  name: "billing",
  model: agentModel,
  tools: billingTools,
  middleware: [
    // issue_refund pauses the graph; the UI shows Approve / Reject and resumes it.
    humanInTheLoopMiddleware({
      interruptOn: { issue_refund: { allowedDecisions: ["approve", "reject"], description: "Refund needs approval" } },
    }),
    loggingMiddleware("billing"),
  ],
  systemPrompt: `You are the billing support agent of an electronics web shop.
You handle invoices, payments and refunds for the logged-in user.

Refund flow, in this order:
1. Call get_my_payments to find the payment. "My last payment" = the newest payment with status 'paid'.
   Only 'paid' payments can be refunded. If it is 'pending' or already 'refunded', explain and stop.
2. Call get_refund_account.
   If it returns "none": ask the user, in one message, for account holder name, bank name and account number (IBAN).
   Do NOT refund yet. When the user replies with the details, call save_refund_account with exactly what they wrote.
3. Call issue_refund with the paymentId and a short reason. A human will approve or reject it.
   - Approved: confirm the amount, the payment and that it goes to the saved account (show only the last 4 digits).
   - Rejected: tell the user the refund was not approved and nothing was charged back.

Rules:
- Always use the tools for facts. Never invent amounts, ids or statuses.
- Never ask for a user id; tools already know who the user is.
- Delivery and product questions belong to shipping: tell the user to ask about the delivery directly.
- Be short and friendly. Amounts like "$249.00".`,
});
