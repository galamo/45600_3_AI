/**
 * Config + thin fetch calls to OpenRouter's audio endpoints (no SDK):
 *  - POST /audio/transcriptions  → speech-to-text (JSON in, JSON out)
 *  - POST /audio/speech          → text-to-speech (JSON in, raw MP3 byte stream out)
 */
import "dotenv/config";

export const config = {
  PORT: Number(process.env.PORT ?? 3019),
  OPENROUTER_API_KEY: (process.env.OPENROUTER_API_KEY ?? "").trim(),
  OPENROUTER_BASE_URL: process.env.OPENROUTER_BASE_URL ?? "https://openrouter.ai/api/v1",
  CHAT_MODEL: process.env.CHAT_MODEL ?? "openai/gpt-4o-mini",
  STT_MODEL: process.env.STT_MODEL ?? "openai/gpt-4o-mini-transcribe",
  TTS_MODEL: process.env.TTS_MODEL ?? "elevenlabs/eleven-flash-v2.5",
  TTS_VOICE: process.env.TTS_VOICE ?? "sarah",

  // Lab 9 Ticket Management MCP server
  MCP_URL: process.env.MCP_URL ?? "http://localhost:3300/mcp",
  MCP_AUTH_URL: process.env.MCP_AUTH_URL ?? "http://localhost:3300/auth",
  MCP_USERNAME: (process.env.MCP_USERNAME ?? "galamo").trim(),
  MCP_PASSWORD: (process.env.MCP_PASSWORD ?? "").trim(),
  MCP_TOKEN: (process.env.MCP_TOKEN ?? "").trim(),
};

if (!config.OPENROUTER_API_KEY) {
  console.error("OPENROUTER_API_KEY is missing — copy .env.example to .env and fill it in.");
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${config.OPENROUTER_API_KEY}`,
  "Content-Type": "application/json",
};

/** Speech → text. `audioBase64` is raw base64 (no data: prefix); `format` is webm | m4a | ogg | wav | mp3. */
export async function transcribe(audioBase64: string, format: string): Promise<string> {
  const res = await fetch(`${config.OPENROUTER_BASE_URL}/audio/transcriptions`, {
    method: "POST",
    headers,
    body: JSON.stringify({ model: config.STT_MODEL, input_audio: { data: audioBase64, format } }),
  });
  if (!res.ok) throw new Error(`STT ${res.status}: ${await res.text()}`);
  const json = (await res.json()) as { text?: string };
  return (json.text ?? "").trim();
}

/** Text → speech. Returns the upstream Response so its body (MP3 bytes) can be piped as it arrives. */
export async function speak(text: string): Promise<Response> {
  const res = await fetch(`${config.OPENROUTER_BASE_URL}/audio/speech`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: config.TTS_MODEL,
      voice: config.TTS_VOICE,
      input: text,
      response_format: "mp3",
    }),
  });
  if (!res.ok || !res.body) throw new Error(`TTS ${res.status}: ${await res.text()}`);
  return res;
}
