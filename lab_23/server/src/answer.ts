/** The last step of both pipelines. Same model and same rules, so only the context differs. */
import { chatModel } from "./models.js";
import type { Fact } from "./graphrag.js";
import type { ChunkHit } from "./rag.js";

const SYSTEM_PROMPT = `You answer questions about HarborCart, a company that runs online shops for its customers.

Rules:
1. Use only the context. Never guess a connection that the context does not state.
2. The context may hold documents and graph facts. A fact "A -REL-> B" goes from A to B, and facts can be chained.
3. If one thing fails, everything that stores data in it, depends on it or uses it is affected too.
4. Start with the direct answer, then show the chain of facts that leads to it.
5. If the context is not enough, say which connection is missing.
6. Keep it under 120 words. Plain text, no Markdown.`;

export async function answerFrom(question: string, chunks: ChunkHit[], facts: Fact[] = []): Promise<string> {
  const documents = chunks.map((c) => `<document source="${c.source}">\n${c.content}\n</document>`).join("\n");
  const graph = facts.map((f) => `${f.source} -${f.relation}-> ${f.target}`).join("\n");
  const context = facts.length ? `${documents}\n<graph_facts>\n${graph}\n</graph_facts>` : documents;

  const reply = await chatModel.invoke([
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: `<context>\n${context}\n</context>\n\nQuestion: ${question}` },
  ]);
  return reply.text.trim();
}
