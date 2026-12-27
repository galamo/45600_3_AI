/** Express server: one endpoint that asks both pipelines, plus the static page. */
import express, { type NextFunction, type Request, type Response } from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { askBoth } from "./ask.js";
import { config } from "./config.js";
import { QUESTIONS } from "./questions.js";

const app = express();
app.use(express.json());
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public")));

app.get("/api/questions", (_req, res) => {
  res.json(QUESTIONS.map(({ label, question }) => ({ label, question })));
});

app.post("/api/ask", async (req, res) => {
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  if (!question) {
    res.status(400).json({ error: "question is required" });
    return;
  }
  res.json(await askBoth(question));
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  // Postgres error 42P01: the table does not exist yet.
  const notIngested = (err as { code?: string }).code === "42P01";
  res.status(500).json({
    error: notIngested ? "The database is empty. Run: npm run ingest" : "The request failed. See the server log.",
  });
});

app.listen(config.PORT, () => console.log(`Lab 23: http://localhost:${config.PORT}`));
