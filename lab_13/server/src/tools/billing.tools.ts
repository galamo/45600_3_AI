// Payment, refund-account and refund tools. Every query is scoped to the logged-in user.
// issue_refund only runs after a human approves it (humanInTheLoopMiddleware in billing.agent.ts).
import { tool } from "langchain";
import { z } from "zod";
import { pool } from "../db.js";
import { userIdFrom } from "./user-id.js";

export const getMyPayments = tool(
  async (_input, config) => {
    const { rows } = await pool.query(
      `SELECT pay.id, pay.order_id, p.name AS product, pay.amount, pay.method, pay.status, pay.paid_at
       FROM payments pay
       JOIN orders o ON o.id = pay.order_id
       JOIN products p ON p.id = o.product_id
       WHERE pay.user_id = $1 ORDER BY pay.paid_at DESC`,
      [userIdFrom(config)],
    );
    return JSON.stringify(rows);
  },
  {
    name: "get_my_payments",
    description: "List the current user's payments, newest first (id, order, product, amount, method, status).",
    schema: z.object({}),
  },
);

export const getRefundAccount = tool(
  async (_input, config) => {
    const { rows } = await pool.query(
      `SELECT holder_name, bank_name, account_number FROM refund_accounts WHERE user_id = $1`,
      [userIdFrom(config)],
    );
    return rows[0] ? JSON.stringify(rows[0]) : "none";
  },
  {
    name: "get_refund_account",
    description: "Get the bank account refunds are paid to. Returns 'none' if the user has not saved one.",
    schema: z.object({}),
  },
);

export const saveRefundAccount = tool(
  async ({ holderName, bankName, accountNumber }, config) => {
    await pool.query(
      `INSERT INTO refund_accounts (user_id, holder_name, bank_name, account_number)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id) DO UPDATE
         SET holder_name = $2, bank_name = $3, account_number = $4, updated_at = now()`,
      [userIdFrom(config), holderName, bankName, accountNumber],
    );
    return "Refund account saved.";
  },
  {
    name: "save_refund_account",
    description: "Save the user's refund bank account. Only call with details the user typed in this chat.",
    schema: z.object({
      holderName: z.string().min(2),
      bankName: z.string().min(2),
      accountNumber: z.string().min(4).describe("IBAN or account number, as the user wrote it"),
    }),
  },
);

export const issueRefund = tool(
  async ({ paymentId, reason }, config) => {
    const userId = userIdFrom(config);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const pay = await client.query(
        `SELECT id, amount, status FROM payments WHERE id = $1 AND user_id = $2 FOR UPDATE`,
        [paymentId, userId],
      );
      const payment = pay.rows[0];
      if (!payment) throw new Error(`Payment ${paymentId} not found for this user.`);
      if (payment.status !== "paid") throw new Error(`Payment ${paymentId} is '${payment.status}', only 'paid' can be refunded.`);
      const acct = await client.query(`SELECT 1 FROM refund_accounts WHERE user_id = $1`, [userId]);
      if (!acct.rowCount) throw new Error("No refund account on file. Ask the user for one first.");

      const refund = await client.query(
        `INSERT INTO refunds (user_id, payment_id, amount, reason) VALUES ($1, $2, $3, $4)
         RETURNING id, payment_id, amount, reason, created_at`,
        [userId, paymentId, payment.amount, reason],
      );
      await client.query(`UPDATE payments SET status = 'refunded' WHERE id = $1`, [paymentId]);
      await client.query("COMMIT");
      return JSON.stringify({ ok: true, refund: refund.rows[0], paymentStatus: "refunded" });
    } catch (err) {
      await client.query("ROLLBACK");
      return `Refund failed: ${err instanceof Error ? err.message : String(err)}`;
    } finally {
      client.release();
    }
  },
  {
    name: "issue_refund",
    description: "Refund one 'paid' payment to the user's refund account. Requires human approval before it runs.",
    schema: z.object({
      paymentId: z.number().int(),
      reason: z.string().min(3).describe("Short reason, in the user's words"),
    }),
  },
);

export const billingTools = [getMyPayments, getRefundAccount, saveRefundAccount, issueRefund];
