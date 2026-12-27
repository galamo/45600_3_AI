/** Speech-to-text and text-to-speech, through OpenRouter's audio endpoints. */
import { config } from "./config.js";

async function post(path: string, body: object): Promise<Response> {
  const res = await fetch(`${config.OPENROUTER_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.OPENROUTER_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} ${res.status}: ${await res.text()}`);
  return res;
}

/** Telegram voice messages are OGG files. */
export async function speechToText(audio: Buffer): Promise<string> {
  const res = await post("/audio/transcriptions", {
    model: config.STT_MODEL,
    input_audio: { data: audio.toString("base64"), format: "ogg" },
  });
  const { text } = (await res.json()) as { text?: string };
  return (text ?? "").trim();
}

/** Returns an MP3, which Telegram accepts as a voice message. */
export async function textToSpeech(text: string): Promise<Buffer> {
  const res = await post("/audio/speech", {
    model: config.TTS_MODEL,
    voice: config.TTS_VOICE,
    input: text,
    response_format: "mp3",
  });
  return Buffer.from(await res.arrayBuffer());
}
