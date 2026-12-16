/**
 * Voice chat graph:
 *
 *   START ─┬─ (audio?) ─► transcribe ─┐
 *          └─ (text)   ─► user_text  ─┴─► respond ─┬─ (voice?) ─► speak ─► END
 *                                                  └────────────────────► END
 *
 * - transcribe: OpenRouter speech-to-text → HumanMessage
 * - respond:    OpenRouter chat model (tokens are streamed out via streamMode "messages")
 * - speak:      registers the reply for text-to-speech and returns a URL; the MP3 bytes are
 *               generated lazily and streamed when the browser opens that URL (see server.ts)
 *
 * MemorySaver keeps the conversation per thread_id, so follow-up questions have context.
 */
import { randomUUID } from "node:crypto";
import { Annotation, END, MemorySaver, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatOpenRouter } from "@langchain/openrouter";
import { config, transcribe } from "./openrouter.js";

/** Replies waiting to be turned into speech: id → text (consumed by GET /api/tts/:id). */
export const ttsQueue = new Map<string, string>();

export function queueSpeech(text: string): string {
  const id = randomUUID();
  ttsQueue.set(id, text);
  return `/api/tts/${id}`;
}

const State = Annotation.Root({
  ...MessagesAnnotation.spec,
  text: Annotation<string | null>, // typed input (this turn)
  audio: Annotation<string | null>, // recorded input, base64 (this turn)
  audioFormat: Annotation<string | null>,
  voice: Annotation<boolean>, // answer with audio too?
  transcript: Annotation<string | null>,
  audioUrl: Annotation<string | null>,
});
type S = typeof State.State;

const model = new ChatOpenRouter({ model: config.CHAT_MODEL, apiKey: config.OPENROUTER_API_KEY, temperature: 0.5 });

const SYSTEM = new SystemMessage(
  "You are a friendly voice assistant. Answer briefly and conversationally (2-4 sentences) " +
    "in the user's language. No markdown, lists or emojis — your answer may be read aloud.",
);

async function transcribeNode(s: S): Promise<Partial<S>> {
  const transcript = await transcribe(s.audio!, s.audioFormat ?? "webm");
  if (!transcript) throw new Error("Could not hear any speech in the recording.");
  return { transcript, audio: null, messages: [new HumanMessage(transcript)] };
}

function userTextNode(s: S): Partial<S> {
  return { transcript: null, messages: [new HumanMessage(s.text!)] };
}

async function respondNode(s: S): Promise<Partial<S>> {
  const reply = await model.invoke([SYSTEM, ...s.messages]);
  return { messages: [reply] };
}

function speakNode(s: S): Partial<S> {
  const last = s.messages.at(-1);
  return { audioUrl: queueSpeech(String(last?.content ?? "")) };
}

export const graph = new StateGraph(State)
  .addNode("transcribe", transcribeNode)
  .addNode("user_text", userTextNode)
  .addNode("respond", respondNode)
  .addNode("speak", speakNode)
  .addConditionalEdges(START, (s) => (s.audio ? "transcribe" : "user_text"), ["transcribe", "user_text"])
  .addEdge("transcribe", "respond") // stt 
  .addEdge("user_text", "respond")
  .addConditionalEdges("respond", (s) => (s.voice ? "speak" : END), ["speak", END])
  .addEdge("speak", END) // tts
  .compile({ checkpointer: new MemorySaver() });
