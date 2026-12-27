/** Pipeline 1, vector RAG: question → embedding → most similar chunks → answer. */
import { answerFrom } from "./answer.js";
import { config } from "./config.js";
import { pool, toVector } from "./db.js";
import { embeddings } from "./models.js";

export interface ChunkHit { id: number; source: string; content: string; similarity: number }

/** "<=>" is pgvector's cosine distance: 0 means the same direction. */
export async function searchChunks(question: string): Promise<ChunkHit[]> {
  const vector = toVector(await embeddings.embedQuery(question));
  const { rows } = await pool.query<ChunkHit>(
    `SELECT id, source, content, 1 - (embedding <=> $1) AS similarity
     FROM chunks ORDER BY embedding <=> $1 LIMIT $2`,
    [vector, config.RETRIEVE_K]
  );
  return rows;
}

export async function askRag(question: string, chunks: ChunkHit[]) {
  return { answer: await answerFrom(question, chunks), chunks };
}
