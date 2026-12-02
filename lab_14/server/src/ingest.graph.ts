/**
 * Graph #1 — ingestion.
 *
 *   START → validate ─ok→ extract ─ok→ split → store → END
 *              └─rejected→ END   └─rejected→ END
 *
 * No LLM calls here; only the store node calls the embeddings API.
 */
import { StateGraph, StateSchema, START, END } from "@langchain/langgraph";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { Document } from "@langchain/core/documents";
import { PDFParse } from "pdf-parse";
import { z } from "zod";
import { config } from "./config.js";
import { vectorStore } from "./models.js";

const State = new StateSchema({
  filename: z.string(),
  mimeType: z.string(),
  buffer: z.instanceof(Buffer),
  text: z.string().default(""),
  chunks: z.array(z.instanceof(Document)).default(() => []),
  status: z.enum(["pending", "ingested", "rejected"]).default("pending"),
  message: z.string().default(""),
  chunkCount: z.number().default(0),
});
type S = typeof State.State;

const MIME_BY_EXT: Record<string, string[]> = {
  pdf: ["application/pdf"],
  txt: ["text/plain"],
  md: ["text/markdown", "text/x-markdown", "text/plain"],
};

/** Returns the lowercase file extension (without the dot). */
const extOf = (name: string) => name.toLowerCase().split(".").pop() ?? "";
/** Builds a state update that marks the file as rejected with a reason. */
const reject = (message: string): Partial<S> => ({ status: "rejected", message });

/** Node 1: checks the file is non-empty, within the size limit, an allowed type, and that its MIME/PDF header match. */
function validate(s: S): Partial<S> {
  const maxBytes = config.MAX_UPLOAD_MB * 1024 * 1024;
  const ext = extOf(s.filename);
  if (s.buffer.length === 0) return reject("The file is empty.");
  if (s.buffer.length > maxBytes) {
    const mb = (s.buffer.length / 1024 / 1024).toFixed(1);
    return reject(`The file is too large (${mb} MB). The limit is ${config.MAX_UPLOAD_MB} MB.`);
  }
  if (!config.ALLOWED_TYPES.includes(ext)) {
    return reject(`The file type ".${ext}" is not allowed. Allowed types: ${config.ALLOWED_TYPES.join(", ")}.`);
  }
  // Browsers sometimes send application/octet-stream; only reject a mime that clearly contradicts the extension.
  const expected = MIME_BY_EXT[ext] ?? [];
  if (s.mimeType !== "application/octet-stream" && expected.length && !expected.includes(s.mimeType)) {
    return reject(`The file says it is ".${ext}" but its type is "${s.mimeType}".`);
  }
  if (ext === "pdf" && s.buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
    return reject("The file has a .pdf extension but is not a valid PDF.");
  }
  return {};
}

/**
 * Form feed between PDF pages. The split step cuts on this marker.
 * `RecursiveCharacterTextSplitter` cannot do that cut itself: pieces shorter
 * than chunkSize are merged back together, so neighboring pages would rejoin.
 */
const PAGE_BREAK = "\f";

/** Collapses trailing spaces and extra blank lines. Form feeds inside a page become newlines so they cannot look like a page break. */
function cleanText(text: string): string {
  return text
    .replace(/\f/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** pdf-parse's default page joiner: "\n-- 3 of 12 --". */
const PAGE_SEPARATOR = /\n?-- \d+ of \d+ --\n?/;

/**
 * Returns the raw text of every PDF page, in order, using the first strategy that works:
 *  1. Per-page text from the parser (one entry per page).
 *  2. Cut the joined text on the "-- N of M --" page separator.
 *  3. Threshold fallback: cut the joined text every (total lines / page count) lines.
 */
function pdfPages(parsed: { pages: { num: number; text: string }[]; text: string; total: number }): string[] {
  const total = parsed.total;

  // 1. Per-page text.
  if (parsed.pages.length > 0 && parsed.pages.length === total) {
    return [...parsed.pages].sort((a, b) => a.num - b.num).map((page) => page.text);
  }

  // 2. Separator.
  const bySeparator = parsed.text.split(PAGE_SEPARATOR);
  if (bySeparator[0]?.trim() === "") bySeparator.shift();
  if (bySeparator.length > 1 && (total <= 0 || bySeparator.length === total)) {
    return bySeparator;
  }

  // 3. Average lines per page.
  const lines = parsed.text.replace(new RegExp(PAGE_SEPARATOR, "g"), "\n").split("\n");
  const pageCount = Math.max(1, total);
  const linesPerPage = Math.max(1, Math.ceil(lines.length / pageCount));
  const pages: string[] = [];
  for (let i = 0; i < lines.length; i += linesPerPage) {
    pages.push(lines.slice(i, i + linesPerPage).join("\n"));
  }
  return pages;
}

/** Share of characters that are neither printable nor normal whitespace. */
function garbledRatio(text: string): number {
  if (!text) return 1;
  let bad = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (ch === "�" || (code < 32 && ch !== "\n" && ch !== "\r" && ch !== "\t") || (code >= 0xe000 && code <= 0xf8ff)) bad++;
  }
  return bad / text.length;
}

/** Node 2: pulls plain text from the PDF/text file, cleans whitespace, and rejects too-short or garbled text. PDF pages stay separated by a form feed. */
async function extract(s: S): Promise<Partial<S>> {
  let text: string;
  try {
    if (extOf(s.filename) === "pdf") {
      const parser = new PDFParse({ data: new Uint8Array(s.buffer) });
      try {
        const parsed = await parser.getText();
        text = pdfPages(parsed).map(cleanText).join(PAGE_BREAK);
      } finally {
        await parser.destroy();
      }
    } else {
      text = cleanText(s.buffer.toString("utf-8"));
    }
  } catch (err) {
    return reject(`The file could not be read (${err instanceof Error ? err.message : String(err)}).`);
  }

  const plain = text.replaceAll(PAGE_BREAK, "");
  if (plain.length < config.MIN_TEXT_CHARS) {
    return reject(
      `Only ${plain.length} characters of text were found (the minimum is ${config.MIN_TEXT_CHARS}).` +
        (extOf(s.filename) === "pdf" ? " Is it a scanned or image-only PDF?" : "")
    );
  }
  const ratio = garbledRatio(plain);
  if (ratio > config.MAX_GARBLED_RATIO) {
    return reject(
      `The text looks garbled (${(ratio * 100).toFixed(0)}% unreadable characters). Try a different export of the document.`
    );
  }
  return { text };
}

/** Cuts on the form-feed page marker and keeps the original page number, including when a blank page was skipped. */
function splitIntoPages(text: string): { page: number; text: string }[] {
  return text
    .split(PAGE_BREAK)
    .map((body, index) => ({ page: index + 1, text: body.trim() }))
    .filter((slot) => slot.text.length > 0);
}

/** Node 3: for a PDF, exactly one chunk per page. Other files are chunked by size with overlap. */
async function split(s: S): Promise<Partial<S>> {
  if (extOf(s.filename) === "pdf") {
    const chunks = splitIntoPages(s.text).map(
      (page) => new Document({ pageContent: page.text, metadata: { source: s.filename, page: page.page } })
    );
    return { chunks };
  }
  const splitter = new RecursiveCharacterTextSplitter({
    separators: ["\n\n", "\n", " ", ""],
    chunkSize: config.CHUNK_SIZE,
    chunkOverlap: config.CHUNK_OVERLAP,
  });
  const chunks = await splitter.createDocuments([s.text], [{ source: s.filename }]);
  return { chunks };
}

/** Node 4: embeds the chunks and saves them to the pgvector store, then reports success. */
async function store(s: S): Promise<Partial<S>> {
  const vs = await vectorStore();
  await vs.addDocuments(s.chunks);
  const unit = extOf(s.filename) === "pdf" ? "pages" : "chunks";
  return {
    status: "ingested",
    chunkCount: s.chunks.length,
    message: `Ingested ${s.chunks.length} ${unit} from ${s.text.replaceAll(PAGE_BREAK, "").length.toLocaleString()} characters.`,
  };
}

/** Routing helper: goes to the next node, or straight to END if the file was rejected. */
const okOrEnd = (next: string) => (s: S) => (s.status === "rejected" ? END : next);

export const ingestGraph = new StateGraph(State)
  .addNode("validate", validate)
  .addNode("extract", extract)
  .addNode("split", split)
  .addNode("store", store)
  .addEdge(START, "validate") 
  .addConditionalEdges("validate", okOrEnd("extract"), ["extract", END])
  .addConditionalEdges("extract", okOrEnd("split"), ["split", END])
  .addEdge("split", "store")
  .addEdge("store", END)
  .compile({ name: "ingest" });

export interface IngestResult {
  filename: string;
  status: "ingested" | "rejected";
  message: string;
  chunkCount: number;
}

/** Runs the ingest graph on an uploaded file and returns a simple result (status, message, chunk count). */
export async function ingestFile(filename: string, mimeType: string, buffer: Buffer): Promise<IngestResult> {
  const out = await ingestGraph.invoke({ filename, mimeType, buffer });
  return {
    filename,
    status: out.status === "ingested" ? "ingested" : "rejected",
    message: out.message,
    chunkCount: out.chunkCount,
  };
}
