/**
 * Pipeline 2, GraphRAG: the same chunks as vector RAG, plus facts from the graph.
 *   1. find the start entities
 *   2. walk the graph from them, up to MAX_HOPS relations away
 *   3. answer from the chunks and the facts
 */
import { answerFrom } from "./answer.js";
import { config } from "./config.js";
import { pool } from "./db.js";
import { entityKey } from "./ontology.js";
import type { ChunkHit } from "./rag.js";

export interface EntityRow { id: number; type: string; name: string }
export interface Fact {
  source: string; sourceType: string; relation: string; target: string; targetType: string;
  hop: number; document: string;
}

/** Entities named in the question. If there are none, the entities of the best chunk. */
async function findStartEntities(question: string, chunks: ChunkHit[]): Promise<EntityRow[]> {
  const { rows } = await pool.query<EntityRow & { key: string }>("SELECT id, type, name, key FROM entities");
  const words = question.split(/\s+/).map(entityKey).filter(Boolean);
  // Every run of 1 to 4 words, so "Voltis Cloud" matches as one name.
  const phrases = new Set(words.flatMap((_, i) => [1, 2, 3, 4].map((n) => words.slice(i, i + n).join(""))));
  const named = rows.filter((e) => phrases.has(e.key));
  if (named.length > 0) return named;

  const { rows: mentioned } = await pool.query<EntityRow>(
    "SELECT e.id, e.type, e.name FROM mentions m JOIN entities e ON e.id = m.entity_id WHERE m.chunk_id = $1",
    [chunks[0]?.id ?? 0]
  );
  return mentioned;
}

/**
 * Walks the graph with a recursive query. Relations are followed in both directions:
 * from Voltis Cloud we go forward to LedgerDB, then backward to the services that store data in it.
 */
async function walkGraph(startIds: number[]): Promise<Fact[]> {
  const { rows } = await pool.query<Fact>(
    `WITH RECURSIVE walk AS (
       SELECT id AS entity_id, 0 AS hop, ARRAY[id] AS path
       FROM entities WHERE id = ANY($1)
       UNION ALL
       SELECT next.id, walk.hop + 1, walk.path || next.id
       FROM walk
       JOIN relations r ON walk.entity_id IN (r.source_id, r.target_id)
       JOIN entities next ON next.id IN (r.source_id, r.target_id) AND next.id <> ALL(walk.path)
       WHERE walk.hop < $2
     ),
     reached AS (SELECT entity_id, MIN(hop) AS hop FROM walk GROUP BY entity_id)
     SELECT s.name AS source, s.type AS "sourceType", r.type AS relation,
            t.name AS target, t.type AS "targetType",
            LEAST(a.hop, b.hop) + 1 AS hop, c.source AS document
     FROM relations r
     JOIN reached a ON a.entity_id = r.source_id
     JOIN reached b ON b.entity_id = r.target_id
     JOIN entities s ON s.id = r.source_id
     JOIN entities t ON t.id = r.target_id
     JOIN chunks c ON c.id = r.chunk_id
     WHERE LEAST(a.hop, b.hop) < $2
     ORDER BY hop, r.id
     LIMIT $3`,
    [startIds, config.MAX_HOPS, config.MAX_FACTS]
  );
  return rows;
}

export async function askGraphRag(question: string, chunks: ChunkHit[]) {
  const startEntities = await findStartEntities(question, chunks);
  const facts = await walkGraph(startEntities.map((e) => e.id));
  return { answer: await answerFrom(question, chunks, facts), chunks, startEntities, facts };
}
