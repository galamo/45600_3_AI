/** The brain: a LangChain agent (it runs on LangGraph) that remembers each chat. */
import { MemorySaver } from "@langchain/langgraph";
import { ChatOpenRouter } from "@langchain/openrouter";
import { createAgent } from "langchain";
import { config } from "./config.js";

const agent = createAgent({
  model: new ChatOpenRouter({
    model: config.CHAT_MODEL,
    apiKey: config.OPENROUTER_API_KEY,
    baseURL: config.OPENROUTER_BASE_URL,
  }),
  tools: [], // add tools here: APIs, a database, RAG, MCP
  checkpointer: new MemorySaver(), // in memory only: a restart forgets every chat
  systemPrompt: `You are a helpful voice assistant.
Reply in the user's language.
Keep responses short and conversational: they are read aloud.
Do not use markdown, lists or emojis.`,
});

/** The Telegram chat id is the thread id, so every chat has its own history. */
export async function askAgent(text: string, chatId: number): Promise<string> {
  const result = await agent.invoke(
    { messages: [{ role: "user", content: text }] },
    { configurable: { thread_id: String(chatId) } },
  );
  const answer = result.messages.at(-1)?.text.trim();
  if (!answer) throw new Error("The agent returned an empty answer");
  return answer;
}
