// Config, validated once at startup. One .env at the lab root, shared with docker-compose.
import { config as loadDotenv } from "dotenv";
import { fileURLToPath } from "node:url";
import { z } from "zod";

loadDotenv({ path: fileURLToPath(new URL("../../.env", import.meta.url)), quiet: true });

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3013),
  OPENROUTER_API_KEY: z.string().min(1, "Set OPENROUTER_API_KEY in lab_13/.env"),
  ROUTER_MODEL: z.string().default("google/gemini-2.5-flash-lite"),
  AGENT_MODEL: z.string().min(1, "Set AGENT_MODEL in lab_13/.env (a GPT 5.6 OpenRouter id)"),
  JWT_SECRET: z.string().min(16, "Set JWT_SECRET (16+ chars) in lab_13/.env"),
  PG_HOST: z.string().default("localhost"),
  PG_PORT: z.coerce.number().int().positive().default(5433),
  PG_USER: z.string().default("support"),
  PG_PASSWORD: z.string().default("support123"),
  PG_DATABASE: z.string().default("support"),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  • ${i.path.join(".")}: ${i.message}`).join("\n");
  console.error(`Invalid lab_13/.env:\n${issues}`);
  process.exit(1);
}

export const env = parsed.data;
