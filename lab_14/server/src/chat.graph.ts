/**
 * Graph #2 — chat with retrieval.
 *
 *   START → retrieve → rerank → generate → END
 *
 * retrieve: pgvector similarity search (RETRIEVE_K)
 * rerank:   separate RERANKER_MODEL scores each chunk 0..1 (structured output), keeps top N above min score
 * generate: createAgent(CHAT_MODEL) with Tavily web search; PDF context first, web only when needed
 */
import { StateGraph, StateSchema, START, END } from "@langchain/langgraph";
import { createAgent, modelCallLimitMiddleware } from "langchain";
import { AIMessage, HumanMessage, type BaseMessage } from "@langchain/core/messages";
import { TavilySearch } from "@langchain/tavily";
import { z } from "zod";
import { config } from "./config.js";
import { chatModel, vectorStore } from "./models.js";

const Candidate = z.object({
  source: z.string(),
  content: z.string(),
  vectorScore: z.number(),
  rerankScore: z.number().nullable(),
});
type Candidate = z.infer<typeof Candidate>;

const State = new StateSchema({
  question: z.string(),
  candidates: z.array(Candidate).default(() => []),
  context: z.array(Candidate).default(() => []),
  answer: z.string().default(""),
  webSearchUsed: z.boolean().default(false),
});
type S = typeof State.State;

/** Node 1: finds the top-K most similar chunks in pgvector and converts cosine distance to a similarity score. */
async function retrieve(s: S): Promise<Partial<S>> {
  const vs = await vectorStore();
  const hits = await vs.similaritySearchWithScore(s.question, config.RETRIEVE_K);
  // PGVectorStore with cosine returns a distance (0 = identical); expose similarity instead.
  const candidates = hits.map(([doc, distance]) => ({
    source: doc.metadata.page
      ? `${String(doc.metadata.source ?? "unknown")} p.${doc.metadata.page}`
      : String(doc.metadata.source ?? "unknown"),
    content: doc.pageContent,
    vectorScore: Number((1 - distance).toFixed(4)),
    rerankScore: null,
  }));
  return { candidates };
}

const RerankSchema = z.object({
  scores: z
    .array(
      z.object({
        id: z.number().int().describe("The chunk id from the input"),
        score: z.number().min(0).max(1).describe("How useful the chunk is for answering the question, 0 to 1"),
      })
    )
    .describe("One entry per chunk"),
});

/** Node 2: has the reranker LLM score each chunk 0..1, then keeps the best ones above the minimum score (or skips if disabled). */
async function rerank(s: S): Promise<Partial<S>> {
  if (!config.RERANK_ENABLED || s.candidates.length === 0) {
    return { context: s.candidates.slice(0, config.RERANK_TOP_N) };
  }
  const reranker = chatModel(config.RERANKER_MODEL).withStructuredOutput(RerankSchema, { name: "rerank" });
  const chunks = s.candidates.map((c, id) => `<chunk id="${id}">\n${c.content}\n</chunk>`).join("\n\n");
  const { scores } = await reranker.invoke([
    {
      role: "system",
      content:
        "You are a reranker. Score each chunk from 0 to 1 by how directly it helps answer the question. " +
        "1 = directly answers it, 0.5 = related background, 0 = irrelevant. Score every chunk.",
    },
    { role: "user", content: `Question: ${s.question}\n\n${chunks}` },
  ]);

  const byId = new Map(scores.map((x) => [x.id, x.score]));
  const scored = s.candidates.map((c, id) => ({ ...c, rerankScore: byId.get(id) ?? 0 }));
  const context = scored
    .filter((c) => c.rerankScore >= config.RERANK_MIN_SCORE)
    .sort((a, b) => b.rerankScore - a.rerankScore)
    .slice(0, config.RERANK_TOP_N);
  return { candidates: scored, context };
}

const SYSTEM_PROMPT = `You answer questions about documents the user uploaded.

Rules:
1. Answer from the <document_context> first. Cite document facts as [source: <filename>] and include the page when the chunk source has one, for example [source: report.pdf p.2].
2. Use the tavily_search tool ONLY when the question needs information that is outside the documents
   or current (for example comparing the document to how things are today, newer versions, real-world adoption).
   Do not search the web for questions the documents already answer.
3. When you use web results, cite them as [web: <url>].
4. If neither the documents nor the web cover it, say so plainly. Do not make things up.
5. Keep answers concise and well structured (short paragraphs or bullets).`;

const agent = createAgent({
  model: chatModel(config.CHAT_MODEL),
  tools: [new TavilySearch({ maxResults: config.WEB_MAX_RESULTS, tavilyApiKey: config.TAVILY_API_KEY })],
  systemPrompt: SYSTEM_PROMPT,
  middleware: [modelCallLimitMiddleware({ runLimit: config.AGENT_MAX_MODEL_CALLS, exitBehavior: "end" })],
});

/** Extracts the plain text from a message, whether its content is a string or a list of blocks. */
function textOf(m: BaseMessage): string {
  if (typeof m.content === "string") return m.content;
  return m.content.map((b) => (typeof b === "string" ? b : b.type === "text" ? String(b.text ?? "") : "")).join("");
}

/** Node 3: sends the question plus document context to the agent, and returns its final answer and whether web search was used. */
async function generate(s: S): Promise<Partial<S>> {
  const contextBlock = s.context.length
    ? s.context.map((c) => `<chunk source="${c.source}">\n${c.content}\n</chunk>`).join("\n\n")
    : "(no relevant document chunks were found)";

  const result = await agent.invoke({
    messages: [
      new HumanMessage(`<document_context>\n${contextBlock}\n</document_context>\n\nQuestion: ${s.question}`),
    ],
  });

  const messages = result.messages as BaseMessage[];
  const webSearchUsed = messages.some(
    (m) => AIMessage.isInstance(m) && (m.tool_calls ?? []).some((tc) => tc.name === "tavily_search")
  );
  const last = [...messages].reverse().find((m) => AIMessage.isInstance(m) && textOf(m).trim());
  return { answer: last ? textOf(last).trim() : "(no answer)", webSearchUsed };
}

export const chatGraph = new StateGraph(State)
  .addNode("retrieve", retrieve)
  .addNode("rerank", rerank)
  .addNode("generate", generate)
  .addEdge(START, "retrieve")
  .addEdge("retrieve", "rerank")
  .addEdge("rerank", "generate")
  .addEdge("generate", END)
  .compile({ name: "chat" });

export interface ChatResult {
  answer: string;
  webSearchUsed: boolean;
  sources: { source: string; vectorScore: number; rerankScore: number | null; snippet: string }[];
}

/** Runs the chat graph for a question and returns the answer with its sources (scores and snippets). */
export async function chat(question: string): Promise<ChatResult> {
  const out = await chatGraph.invoke({ question });
  return {
    answer: out.answer,
    webSearchUsed: out.webSearchUsed,
    sources: out.context.map((c: Candidate) => ({
      source: c.source,
      vectorScore: c.vectorScore,
      rerankScore: c.rerankScore,
      snippet: c.content.slice(0, 300),
    })),
  };
}
