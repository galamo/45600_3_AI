/**
 * Voice support: thin fetch calls to OpenRouter's audio endpoints.
 *  - transcribe(): POST /audio/transcriptions → speech-to-text
 *  - speak():      POST /audio/speech         → text-to-speech (MP3 byte stream)
 *
 * Open WebUI never talks to OpenRouter directly: its microphone, "read aloud" and
 * call mode hit this server's /v1/audio/* routes, which forward here.
 */
import { config } from "./config.js";

const headers = {
  Authorization: `Bearer ${config.OPENROUTER_API_KEY}`,
  "Content-Type": "application/json",
};

/** Upload mime type / filename → format name the transcription API expects. */
export function audioFormat(mime: string, filename = ""): string {
  const hint = `${mime} ${filename}`.toLowerCase();
  if (hint.includes("webm")) return "webm";
  if (hint.includes("ogg")) return "ogg";
  if (hint.includes("mp4") || hint.includes("m4a") || hint.includes("aac")) return "m4a";
  if (hint.includes("wav")) return "wav";
  if (hint.includes("mpeg") || hint.includes("mp3")) return "mp3";
  return "webm";
}

/** Speech → text. `audioBase64` is raw base64 (no data: prefix). */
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

/** Text → speech. Returns the upstream Response so its MP3 body can be piped as it arrives. */
export async function speak(text: string, voice = config.TTS_VOICE): Promise<Response> {
  const res = await fetch(`${config.OPENROUTER_BASE_URL}/audio/speech`, {
    method: "POST",
    headers,
    body: JSON.stringify({ model: config.TTS_MODEL, voice, input: text, response_format: "mp3" }),
  });
  if (!res.ok || !res.body) throw new Error(`TTS ${res.status}: ${await res.text()}`);
  return res;
}
