/**
 * Express server: upload → ingest graph, chat → chat graph, plus the static UI.
 */
import express, { type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { ingestFile, type IngestResult } from "./ingest.graph.js";
import { chat } from "./chat.graph.js";
import { vectorStore } from "./models.js";

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public")));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
});

app.get("/api/config", (_req, res) => {
  res.json({ maxUploadMb: config.MAX_UPLOAD_MB, allowedTypes: config.ALLOWED_TYPES });
});

app.post("/api/upload", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ status: "rejected", message: "No file was uploaded (field name: file)." });
    return;
  }
  // multer gives latin1-decoded names; restore UTF-8 (e.g. Hebrew filenames)
  const filename = Buffer.from(req.file.originalname, "latin1").toString("utf8");
  const result: IngestResult = await ingestFile(filename, req.file.mimetype, req.file.buffer);
  console.log(`[ingest] ${filename}: ${result.status} — ${result.message}`);
  res.status(result.status === "ingested" ? 200 : 422).json(result);
});

app.post("/api/chat", async (req, res) => {
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  if (!question) {
    res.status(400).json({ error: "question is required" });
    return;
  }
  const result = await chat(question);
  console.log(`[chat] "${question.slice(0, 60)}" → web=${result.webSearchUsed}, sources=${result.sources.length}`);
  res.json(result);
});

/** Files that are in the vector store, with chunk counts. */
app.get("/api/files", async (_req, res) => {
  const vs = await vectorStore();
  const { rows } = await vs.pool.query<{ source: string; chunks: string }>(
    `SELECT metadata->>'source' AS source, COUNT(*) AS chunks FROM ${config.VECTOR_TABLE} GROUP BY 1 ORDER BY 1`
  );
  res.json(rows.map((r) => ({ filename: r.source, status: "ingested", chunkCount: Number(r.chunks) })));
});

// Error mapping: multer size errors use the same JSON shape as a graph rejection.
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? `The file is too large. The limit is ${config.MAX_UPLOAD_MB} MB.`
        : `Upload error: ${err.message}`;
    res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ status: "rejected", message, chunkCount: 0 });
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  console.error("[error]", err);
  res.status(500).json({ status: "rejected", error: message, message });
});

app.listen(config.PORT, () => {
  console.log(`lab_14 RAG server on http://localhost:${config.PORT}`);
});
