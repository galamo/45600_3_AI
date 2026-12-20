/**
 * Voice agent graph connected to Lab 9 Ticket Management MCP:
 *
 * - transcribe: OpenRouter speech-to-text → HumanMessage
 * - user_text:  typed text → HumanMessage
 * - agent:      OpenRouter chat model bound to the Lab 9 MCP tools (streams final answer tokens)
 * - tools:      executes any MCP tool calls requested by the model and returns ToolMessages
 * - speak:      registers the reply for text-to-speech and returns a URL; the MP3 bytes are
 *               generated lazily and streamed when the browser opens that URL (see server.ts)
 *
 * MemorySaver keeps the conversation per thread_id, so follow-up questions have context.
 */
import { randomUUID } from "node:crypto";
import { Annotation, END, MemorySaver, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph";
import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import { ChatOpenRouter } from "@langchain/openrouter";
import { config, transcribe } from "./openrouter.js";
import { getMcpTools } from "./mcp.js";

/** Replies waiting to be turned into speech: id → text (consumed by GET /api/tts/:id). */
export const ttsQueue = new Map<string, string>();

export function queueSpeech(text: string): string {
  const id = randomUUID();
  ttsQueue.set(id, text);
  return `/api/tts/${id}`;
}

const State = Annotation.Root({
  ...MessagesAnnotation.spec,
  text: Annotation<string | null>,
  audio: Annotation<string | null>,
  audioFormat: Annotation<string | null>,
  voice: Annotation<boolean>,
  transcript: Annotation<string | null>,
  audioUrl: Annotation<string | null>,
  lastTools: Annotation<string[]>,
});
type S = typeof State.State;

const baseModel = new ChatOpenRouter({
  model: config.CHAT_MODEL,
  apiKey: config.OPENROUTER_API_KEY,
  baseURL: config.OPENROUTER_BASE_URL,
  temperature: 0,
});

const SYSTEM_PROMPT = `You are a helpful voice assistant for the Lab 9 Ticket Management system.
Use the connected MCP tools to look up tickets, list users, create tickets, update statuses, or close/delete tickets when asked.
Never invent ticket IDs, statuses, or assignees — always rely on tool results.
Keep your answers clear, concise, and natural to hear read aloud:
- Answer in the user's language, normally in one to three short sentences.
- No markdown, bullet lists, code blocks, or emojis; your reply will be spoken via text-to-speech.
- When reporting tickets, mention the ticket ID, title, status, and assignee if available.`;

async function transcribeNode(s: S): Promise<Partial<S>> {
  const transcript = await transcribe(s.audio!, s.audioFormat ?? "webm");
  if (!transcript) throw new Error("Could not hear any speech in the recording.");
  return { transcript, audio: null, messages: [new HumanMessage(transcript)] };
}

function userTextNode(s: S): Partial<S> {
  return { transcript: null, messages: [new HumanMessage(s.text!)] };
}

async function agentNode(s: S): Promise<Partial<S>> {
  const tools = await getMcpTools();
  const modelWithTools = tools.length ? baseModel.bindTools(tools) : baseModel;
  const reply = await modelWithTools.invoke([
    new SystemMessage(SYSTEM_PROMPT),
    ...s.messages,
  ]);
  return { messages: [reply] };
}

async function toolsNode(s: S): Promise<Partial<S>> {
  const last = s.messages.at(-1) as AIMessage | undefined;
  const calls = last?.tool_calls ?? [];
  const tools = await getMcpTools();
  const byName = new Map(tools.map((t) => [t.name, t]));

  const outputs: ToolMessage[] = [];
  const calledNames: string[] = [];

  for (const call of calls) {
    calledNames.push(call.name);
    const tool = byName.get(call.name);
    if (!tool) {
      outputs.push(
        new ToolMessage({
          tool_call_id: call.id ?? randomUUID(),
          name: call.name,
          content: JSON.stringify({ error: `Unknown MCP tool: ${call.name}` }),
        }),
      );
      continue;
    }
    try {
      const result = await tool.invoke(call.args ?? {});
      outputs.push(
        new ToolMessage({
          tool_call_id: call.id ?? randomUUID(),
          name: call.name,
          content: typeof result === "string" ? result : JSON.stringify(result),
        }),
      );
    } catch (err) {
      outputs.push(
        new ToolMessage({
          tool_call_id: call.id ?? randomUUID(),
          name: call.name,
          content: JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
        }),
      );
    }
  }

  return { messages: outputs, lastTools: calledNames };
}

function afterAgent(s: S): "tools" | "speak" | typeof END {
  const last = s.messages.at(-1) as AIMessage | undefined;
  if (last?.tool_calls?.length) return "tools";
  return s.voice ? "speak" : END;
}

function speakNode(s: S): Partial<S> {
  const last = s.messages.at(-1);
  const text = typeof last?.content === "string" ? last.content : "";
  return { audioUrl: text ? queueSpeech(text) : null };
}

export const graph = new StateGraph(State)
  .addNode("transcribe", transcribeNode)
  .addNode("user_text", userTextNode)
  .addNode("agent", agentNode)
  .addNode("tools", toolsNode)
  .addNode("speak", speakNode)
  .addConditionalEdges(START, (s) => (s.audio ? "transcribe" : "user_text"), ["transcribe", "user_text"])
  .addEdge("transcribe", "agent")
  .addEdge("user_text", "agent")
  .addConditionalEdges("agent", afterAgent, ["tools", "speak", END])
  .addEdge("tools", "agent")
  .addEdge("speak", END)
  .compile({ checkpointer: new MemorySaver() });
