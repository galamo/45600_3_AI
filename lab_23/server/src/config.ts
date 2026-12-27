/** Reads .env once and returns typed values. */
import "dotenv/config";
import { z } from "zod";

const positiveInt = z.coerce.number().int().positive();

const schema = z.object({
  PORT: positiveInt,
  DATABASE_URL: z.string().min(1),
  LLM_BASE_URL: z.url(),
  LLM_API_KEY: z.string().min(1, "LLM_API_KEY is required"),
  CHAT_MODEL: z.string().min(1),
  EMBEDDING_MODEL: z.string().min(1),
  EMBEDDING_DIMENSION: positiveInt,
  CHUNK_SIZE: positiveInt,
  CHUNK_OVERLAP: z.coerce.number().int().nonnegative(),
  RETRIEVE_K: positiveInt,
  MAX_HOPS: positiveInt,
  MAX_FACTS: positiveInt,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid .env (copy .env.example to .env and fill it in):");
  for (const issue of parsed.error.issues) console.error(`  ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}

export const config = parsed.data;
