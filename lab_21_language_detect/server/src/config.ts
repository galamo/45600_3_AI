/** Settings from server/.env (see .env.example). */
import "dotenv/config";

export const config = {
  PORT: Number(process.env.PORT ?? 3021),
  OPENROUTER_API_KEY: (process.env.OPENROUTER_API_KEY ?? "").trim(),
  OPENROUTER_BASE_URL: process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1",
  CHAT_MODEL: process.env.CHAT_MODEL ?? "openai/gpt-4o-mini",
  STT_MODEL: process.env.STT_MODEL ?? "openai/gpt-4o-mini-transcribe",
  TTS_MODEL: process.env.TTS_MODEL ?? "elevenlabs/eleven-flash-v2.5",
  TTS_VOICE: process.env.TTS_VOICE ?? "sarah",
  // Speech-to-text that also detects the spoken language (OpenRouter, verbose_json).
  SCRIBE_MODEL: process.env.SCRIBE_MODEL ?? "elevenlabs/scribe-v2",
};

if (!config.OPENROUTER_API_KEY) {
  console.error("OPENROUTER_API_KEY is missing — copy .env.example to .env and fill it in.");
  process.exit(1);
}
