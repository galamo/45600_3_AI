/** Settings from server/.env (see .env.example). */
import "dotenv/config";

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`${name} is missing. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return value;
}

export const config = {
  TELEGRAM_BOT_TOKEN: required("TELEGRAM_BOT_TOKEN"),
  OPENROUTER_API_KEY: required("OPENROUTER_API_KEY"),
  OPENROUTER_BASE_URL: required("OPENROUTER_BASE_URL"),
  CHAT_MODEL: required("CHAT_MODEL"),
  STT_MODEL: required("STT_MODEL"),
  TTS_MODEL: required("TTS_MODEL"),
  TTS_VOICE: required("TTS_VOICE"),
};
