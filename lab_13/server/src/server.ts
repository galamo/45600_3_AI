import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { getHistory, resumeRefund, sendMessage } from "./chat.js";
import { pool } from "./db.js";
import { env } from "./env.js";
import { checkpointer } from "./graph.js";

interface AuthedRequest extends Request {
  user?: { id: number; name: string; email: string };
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "20kb" }));

// ── Auth ──────────────────────────────────────────────────────────────
app.post("/api/login", async (req, res) => {
  const body = z.object({ email: z.email(), password: z.string().min(1) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Email and password are required." });

  // Password is checked in SQL with pgcrypto's crypt().
  const { rows } = await pool.query(
    `SELECT id, name, email FROM users WHERE email = $1 AND password_hash = crypt($2, password_hash)`,
    [body.data.email.toLowerCase(), body.data.password],
  );
  const user = rows[0];
  if (!user) return res.status(401).json({ error: "Wrong email or password." });
  const token = jwt.sign(user, env.JWT_SECRET, { expiresIn: "8h" });
  res.json({ token, user });
});

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace(/^Bearer /, "");
  try {
    const payload = jwt.verify(token ?? "", env.JWT_SECRET) as AuthedRequest["user"];
    req.user = payload;
    next();
  } catch {
    res.status(401).json({ error: "Please log in again." });
  }
}

const api = express.Router();
api.use(requireAuth);

// ── Chat ──────────────────────────────────────────────────────────────
api.get("/history", async (req: AuthedRequest, res) => {
  res.json(await getHistory(req.user!.id));
});

api.post("/chat", async (req: AuthedRequest, res) => {
  const body = z.object({ message: z.string().trim().min(1).max(2000) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Message must be 1–2000 characters." });
  res.json(await sendMessage(req.user!.id, body.data.message));
});

api.post("/chat/resume", async (req: AuthedRequest, res) => {
  const body = z.object({ decision: z.enum(["approve", "reject"]) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "decision must be approve or reject." });
  res.json(await resumeRefund(req.user!.id, body.data.decision));
});

api.delete("/history", async (req: AuthedRequest, res) => {
  await checkpointer.deleteThread(String(req.user!.id));
  res.json({ ok: true });
});

// ── Data for the tabs ─────────────────────────────────────────────────
api.get("/data/products", async (_req, res) => {
  const { rows } = await pool.query(`SELECT id, name, description, price, stock FROM products ORDER BY id`);
  res.json(rows);
});

api.get("/data/orders", async (req: AuthedRequest, res) => {
  const { rows } = await pool.query(
    `SELECT o.id, p.name AS product, o.quantity, o.total, o.status, o.carrier, o.tracking_number, o.eta, o.created_at
     FROM orders o JOIN products p ON p.id = o.product_id WHERE o.user_id = $1 ORDER BY o.created_at DESC`,
    [req.user!.id],
  );
  res.json(rows);
});

api.get("/data/billing", async (req: AuthedRequest, res) => {
  const id = req.user!.id;
  const [payments, account, refunds] = await Promise.all([
    pool.query(
      `SELECT pay.id, pay.order_id, p.name AS product, pay.amount, pay.method, pay.status, pay.paid_at
       FROM payments pay JOIN orders o ON o.id = pay.order_id JOIN products p ON p.id = o.product_id
       WHERE pay.user_id = $1 ORDER BY pay.paid_at DESC`,
      [id],
    ),
    pool.query(`SELECT holder_name, bank_name, account_number, updated_at FROM refund_accounts WHERE user_id = $1`, [id]),
    pool.query(`SELECT id, payment_id, amount, reason, created_at FROM refunds WHERE user_id = $1 ORDER BY created_at DESC`, [id]),
  ]);
  res.json({ payments: payments.rows, refundAccount: account.rows[0] ?? null, refunds: refunds.rows });
});

app.use("/api", api);

// Express 5 forwards rejected promises here.
app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
  if (!err.status) console.error(err);
  res.status(err.status ?? 500).json({ error: err.status ? err.message : "Something went wrong on the server." });
});

await checkpointer.setup(); // creates the LangGraph checkpoint tables if missing
app.listen(env.PORT, () => {
  console.log(`Lab 13 API on http://localhost:${env.PORT}  (router ${env.ROUTER_MODEL}, agents ${env.AGENT_MODEL})`);
});
