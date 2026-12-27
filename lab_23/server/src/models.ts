/** The chat model and the embedding model. Both talk to any OpenAI-compatible API. */
import { ChatOpenAI, OpenAIEmbeddings } from "@langchain/openai";
import { config } from "./config.js";

const configuration = { baseURL: config.LLM_BASE_URL };

export const chatModel = new ChatOpenAI({
  model: config.CHAT_MODEL,
  apiKey: config.LLM_API_KEY,
  temperature: 0,
  configuration,
});

export const embeddings = new OpenAIEmbeddings({
  model: config.EMBEDDING_MODEL,
  apiKey: config.LLM_API_KEY,
  dimensions: config.EMBEDDING_DIMENSION,
  configuration,
});
