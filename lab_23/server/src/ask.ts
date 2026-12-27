/** Runs both pipelines on one question. The vector search runs once and both of them get its result. */
import { askGraphRag } from "./graphrag.js";
import { askRag, searchChunks } from "./rag.js";

export async function askBoth(question: string) {
  const chunks = await searchChunks(question);
  const [rag, graphRag] = await Promise.all([askRag(question, chunks), askGraphRag(question, chunks)]);
  return { question, rag, graphRag };
}
