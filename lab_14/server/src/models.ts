/**
 * The three shared building blocks: chat model factory, embeddings, and the pgvector store.
 * Chat + reranker go through OpenRouter (ChatOpenRouter); embeddings use OpenRouter's
 * OpenAI-compatible /embeddings endpoint.
 */
import { ChatOpenRouter } from "@langchain/openrouter";
import { OpenAIEmbeddings } from "@langchain/openai";
import { PGVectorStore } from "@langchain/community/vectorstores/pgvector";
import { config } from "./config.js";

/** Creates a deterministic (temperature 0) OpenRouter chat model for the given model name. */
export function chatModel(model: string): ChatOpenRouter {
  return new ChatOpenRouter({ model, apiKey: config.OPENROUTER_API_KEY, temperature: 0 });
}

export const embeddings = new OpenAIEmbeddings({
  model: config.EMBEDDING_MODEL,
  apiKey: config.OPENROUTER_API_KEY,
  dimensions: config.EMBEDDING_DIMENSION,
  configuration: { baseURL: config.OPENROUTER_BASE_URL },
});

let store: Promise<PGVectorStore> | null = null;

/** Lazily creates the table (and the vector extension) on first use. */
export function vectorStore(): Promise<PGVectorStore> {
  store ??= PGVectorStore.initialize(embeddings, {
    postgresConnectionOptions: { connectionString: config.DATABASE_URL },
    tableName: config.VECTOR_TABLE,
    dimensions: config.EMBEDDING_DIMENSION,
    distanceStrategy: "cosine",
  }).catch((err) => {
    store = null; // allow a retry once the DB is up
    throw err;
  });
  return store;
}
