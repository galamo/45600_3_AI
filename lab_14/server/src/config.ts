/**
 * Reads process.env once and returns typed values. Every tunable for the lab lives in .env.
 */
import "dotenv/config";
import { z } from "zod";

const bool = z
  .string()
  .transform((v) => v.trim().toLowerCase() === "true");

const schema = z.object({
  PORT: z.coerce.number().int().positive(),
  DATABASE_URL: z.string().min(1),
  OPENROUTER_API_KEY: z.string().min(1, "OPENROUTER_API_KEY is required"),
  OPENROUTER_BASE_URL: z.url(),
  TAVILY_API_KEY: z.string().min(1, "TAVILY_API_KEY is required"),
  CHAT_MODEL: z.string().min(1),
  RERANKER_MODEL: z.string().min(1),
  EMBEDDING_MODEL: z.string().min(1),
  EMBEDDING_DIMENSION: z.coerce.number().int().positive(),
  VECTOR_TABLE: z.string().regex(/^[a-z_][a-z0-9_]*$/),
  CHUNK_SIZE: z.coerce.number().int().positive(),
  CHUNK_OVERLAP: z.coerce.number().int().nonnegative(),
  RETRIEVE_K: z.coerce.number().int().positive(),
  RERANK_ENABLED: bool,
  RERANK_TOP_N: z.coerce.number().int().positive(),
  RERANK_MIN_SCORE: z.coerce.number().min(0).max(1),
  WEB_MAX_RESULTS: z.coerce.number().int().positive(),
  AGENT_MAX_MODEL_CALLS: z.coerce.number().int().positive(),
  MAX_UPLOAD_MB: z.coerce.number().positive(),
  ALLOWED_TYPES: z
    .string()
    .transform((v) => v.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean)),
  MIN_TEXT_CHARS: z.coerce.number().int().nonnegative(),
  MAX_GARBLED_RATIO: z.coerce.number().min(0).max(1),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid .env (copy .env.example to .env and fill it in):");
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}

export const config = parsed.data;
export type Config = typeof config;
