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
import { logger } from "./logger.js";

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public")));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
});

/** GET /api/config — tells the UI the upload size limit and allowed file types. */
app.get("/api/config", (_req, res) => {
  res.json({ maxUploadMb: config.MAX_UPLOAD_MB, allowedTypes: config.ALLOWED_TYPES });
});

/** POST /api/upload — receives one file and runs it through the ingest graph (200 if ingested, 422 if rejected). */
app.post("/api/upload", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ status: "rejected", message: "No file was uploaded (field name: file)." });
    return;
  }
  // multer gives latin1-decoded names; restore UTF-8 (e.g. Hebrew filenames)
  const filename = Buffer.from(req.file.originalname, "latin1").toString("utf8");
  const started = Date.now();
  const result: IngestResult = await ingestFile(filename, req.file.mimetype, req.file.buffer);
  logger.info("ingest.finished", {
    filename,
    mimeType: req.file.mimetype,
    sizeBytes: req.file.size,
    status: result.status,
    chunkCount: result.chunkCount,
    message: result.message,
    durationMs: Date.now() - started,
  });
  res.status(result.status === "ingested" ? 200 : 422).json(result);
});

/** POST /api/chat — validates the question and returns the chat graph's answer with sources. */
app.post("/api/chat", async (req, res) => {
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  if (!question) {
    res.status(400).json({ error: "question is required" });
    return;
  }
  const started = Date.now();
  const result = await chat(question);
  logger.info("chat.answered", {
    question: question.slice(0, 200),
    webSearchUsed: result.webSearchUsed,
    sourcesCount: result.sources.length,
    sources: result.sources.map((s) => ({ source: s.source, vectorScore: s.vectorScore, rerankScore: s.rerankScore })),
    answerChars: result.answer.length,
    durationMs: Date.now() - started,
  });
  res.json(result);
});

/** GET /api/files — lists the files stored in the vector store, with chunk counts. */
app.get("/api/files", async (_req, res) => {
  const vs = await vectorStore();
  const { rows } = await vs.pool.query<{ source: string; chunks: string }>(
    `SELECT metadata->>'source' AS source, COUNT(*) AS chunks FROM ${config.VECTOR_TABLE} GROUP BY 1 ORDER BY 1`
  );
  res.json(rows.map((r) => ({ filename: r.source, status: "ingested", chunkCount: Number(r.chunks) })));
});

/** Global error handler — maps multer size/upload errors to a rejection-style JSON, and everything else to a 500. */
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof multer.MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? `The file is too large. The limit is ${config.MAX_UPLOAD_MB} MB.`
        : `Upload error: ${err.message}`;
    res.status(err.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({ status: "rejected", message, chunkCount: 0 });
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  logger.error("request.failed", { method: req.method, path: req.path, error: err, message });
  res.status(500).json({ status: "rejected", error: message, message });
});

app.listen(config.PORT, () => {
  logger.info("server.started", { port: config.PORT, url: `http://localhost:${config.PORT}` });
});
