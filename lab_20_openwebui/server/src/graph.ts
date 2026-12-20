/**
 * A simple LangGraph agent that answers questions:
 *
 *   START ─► agent ◄─► tools
 *              │
 *              └─► END   (when the model stops asking for tools)
 *
 * - agent: OpenRouter chat model with two small tools bound to it
 * - tools: runs the tool calls the model asked for and returns ToolMessages
 *
 * No checkpointer: Open WebUI sends the whole conversation with every request,
 * so the history arrives in `messages` each time.
 */
import { END, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { type AIMessage, SystemMessage } from "@langchain/core/messages";
import { tool } from "@langchain/core/tools";
import { ChatOpenRouter } from "@langchain/openrouter";
import { z } from "zod";
import { config } from "./config.js";

const getCurrentTime = tool(
  async ({ timeZone }) => {
    const zone = timeZone || "UTC";
    try {
      return new Date().toLocaleString("en-US", { timeZone: zone, dateStyle: "full", timeStyle: "long" });
    } catch {
      return `Unknown time zone: ${zone}`;
    }
  },
  {
    name: "get_current_time",
    description: "Current date and time. Use for any question about today, now, or the time somewhere.",
    schema: z.object({
      timeZone: z.string().optional().describe("IANA time zone such as Asia/Jerusalem or America/New_York"),
    }),
  },
);

const calculator = tool(
  async ({ expression }) => {
    // Digits, whitespace, operators and parentheses only: nothing else reaches Function().
    if (!/^[\d\s.+\-*/%()]+$/.test(expression)) return "Only numbers and + - * / % ( ) are allowed.";
    try {
      const value = Function(`"use strict"; return (${expression});`)();
      return Number.isFinite(value) ? String(value) : "The result is not a finite number.";
    } catch {
      return "Could not evaluate that expression.";
    }
  },
  {
    name: "calculator",
    description: "Evaluate an arithmetic expression exactly. Use it instead of doing math in your head.",
    schema: z.object({ expression: z.string().describe("For example: (12.5 * 4) / 3") }),
  },
);

const tools = [getCurrentTime, calculator];

const model = new ChatOpenRouter({
  model: config.CHAT_MODEL,
  apiKey: config.OPENROUTER_API_KEY,
  baseURL: config.OPENROUTER_BASE_URL,
  temperature: 0.2,
}).bindTools(tools);

const SYSTEM_PROMPT = `You are the Lab 20 assistant, answering questions in Open WebUI.
Answer in the user's language, clearly and briefly.
Use get_current_time for dates and times, and calculator for any arithmetic.
Your replies may be read aloud, so prefer plain sentences over tables and long lists.
Write numbers as digits.`;

async function agentNode(state: typeof MessagesAnnotation.State) {
  const reply = await model.invoke([new SystemMessage(SYSTEM_PROMPT), ...state.messages]);
  return { messages: [reply] };
}

function nextStep(state: typeof MessagesAnnotation.State): "tools" | typeof END {
  const last = state.messages.at(-1) as AIMessage | undefined;
  return last?.tool_calls?.length ? "tools" : END;
}

export const graph = new StateGraph(MessagesAnnotation)
  .addNode("agent", agentNode)
  .addNode("tools", new ToolNode(tools))
  .addEdge(START, "agent")
  .addConditionalEdges("agent", nextStep, ["tools", END])
  .addEdge("tools", "agent")
  .compile();
