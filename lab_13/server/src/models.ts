import { ChatOpenRouter } from "@langchain/openrouter";
import { env } from "./env.js";

// Cheap, fast model for routing only.
export const routerModel = new ChatOpenRouter({
  model: env.ROUTER_MODEL,
  apiKey: env.OPENROUTER_API_KEY,
  temperature: 0,
  maxTokens: 200,
});

// The model behind the three agents. No temperature: GPT 5.x reasoning models reject it.
export const agentModel = new ChatOpenRouter({
  model: env.AGENT_MODEL,
  apiKey: env.OPENROUTER_API_KEY,
  maxTokens: 4000,
});
