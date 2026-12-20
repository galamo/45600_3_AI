/**
 * Language detection from the recording itself, through OpenRouter.
 *
 * OpenRouter's speech-to-text endpoint with model `elevenlabs/scribe-v2` and
 * response_format "verbose_json" returns, besides the text:
 *   { language: "heb", language_confidence: 0.99997, segments: [{ start, end, text }], duration }
 * So one call gives both the transcript and the spoken language, with a real confidence score.
 */
import { config } from "./config.js";

export type ScribeResult = {
  text: string;
  /** ISO 639-3 code from Scribe, e.g. "heb"; null if the model did not report one */
  languageCode: string | null;
  confidence: number | null;
  duration: number | null;
};

type VerboseTranscription = {
  text?: string;
  language?: string;
  language_confidence?: number;
  duration?: number;
};

/** Speech → { text, language }. `audioBase64` is raw base64 (no data: prefix). */
export async function scribeDetect(audioBase64: string, format: string): Promise<ScribeResult> {
  const res = await fetch(`${config.OPENROUTER_BASE_URL}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: config.SCRIBE_MODEL,
      response_format: "verbose_json", // adds language + language_confidence to the response
      input_audio: { data: audioBase64, format },
    }),
  });
  if (!res.ok) throw new Error(`${config.SCRIBE_MODEL} ${res.status}: ${await res.text()}`);
  const json = (await res.json()) as VerboseTranscription;
  return {
    text: (json.text ?? "").trim(),
    languageCode: json.language?.toLowerCase() || null,
    confidence: typeof json.language_confidence === "number" ? json.language_confidence : null,
    duration: json.duration ?? null,
  };
}
