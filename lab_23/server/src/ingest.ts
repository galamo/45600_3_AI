/**
 * Ingestion for both pipelines:
 *   1. read the files in data/
 *   2. split them into chunks
 *   3. embed the chunks                        → vector RAG stops here
 *   4. extract entities and relations by LLM   → only GraphRAG needs this
 *   5. save everything in one transaction
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type pg from "pg";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import { config } from "./config.js";
import { pool, resetSchema, toVector } from "./db.js";
import { extractGraph, type Entity, type Graph } from "./extract.js";
import { embeddings } from "./models.js";
import { entityKey } from "./ontology.js";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const EXTRACT_CONCURRENCY = 4;

interface Chunk { source: string; content: string }

async function loadChunks(): Promise<Chunk[]> {
  const files = (await readdir(DATA_DIR, { recursive: true })).filter((f) => f.endsWith(".md")).sort();
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: config.CHUNK_SIZE,
    chunkOverlap: config.CHUNK_OVERLAP,
  });
  const chunks: Chunk[] = [];
  for (const file of files) {
    const text = await readFile(path.join(DATA_DIR, file), "utf8");
    for (const content of await splitter.splitText(text)) chunks.push({ source: file, content });
  }
  return chunks;
}

/** Inserts the entity, or finds the existing one with the same type and key. */
async function saveEntity(client: pg.PoolClient, entity: Entity): Promise<number> {
  const { rows } = await client.query<{ id: number }>(
    `INSERT INTO entities (type, key, name) VALUES ($1, $2, $3)
     ON CONFLICT (type, key) DO UPDATE SET name = entities.name
     RETURNING id`,
    [entity.type, entityKey(entity.name), entity.name]
  );
  return rows[0]!.id;
}

async function save(chunks: Chunk[], vectors: number[][], graphs: Graph[]): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await resetSchema(client);
    for (const [i, chunk] of chunks.entries()) {
      const { rows } = await client.query<{ id: number }>(
        "INSERT INTO chunks (source, content, embedding) VALUES ($1, $2, $3) RETURNING id",
        [chunk.source, chunk.content, toVector(vectors[i]!)]
      );
      const chunkId = rows[0]!.id;

      for (const entity of graphs[i]!.entities) {
        const entityId = await saveEntity(client, entity);
        await client.query("INSERT INTO mentions VALUES ($1, $2) ON CONFLICT DO NOTHING", [chunkId, entityId]);
      }
      for (const { source, type, target } of graphs[i]!.relations) {
        await client.query(
          `INSERT INTO relations (source_id, type, target_id, chunk_id) VALUES ($1, $2, $3, $4)
           ON CONFLICT DO NOTHING`,
          [await saveEntity(client, source), type, await saveEntity(client, target), chunkId]
        );
      }
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

try {
  const chunks = await loadChunks();
  console.log(`1-2. Loaded ${chunks.length} chunks`);

  const vectors = await embeddings.embedDocuments(chunks.map((c) => c.content));
  console.log(`3.   Embedded ${vectors.length} chunks (${vectors[0]?.length} dimensions)`);

  console.log(`4.   Extracting the graph, one LLM call per chunk, ${EXTRACT_CONCURRENCY} at a time:`);
  const graphs: Graph[] = [];
  for (let i = 0; i < chunks.length; i += EXTRACT_CONCURRENCY) {
    const group = chunks.slice(i, i + EXTRACT_CONCURRENCY);
    const results = await Promise.all(group.map((chunk) => extractGraph(chunk.content)));
    for (const [j, graph] of results.entries()) {
      graphs.push(graph);
      console.log(`     ${group[j]!.source}`);
      for (const r of graph.relations) console.log(`       ${r.source.name} -${r.type}-> ${r.target.name}`);
      for (const d of graph.dropped) console.log(`       dropped (not allowed by the ontology): ${d}`);
    }
  }

  await save(chunks, vectors, graphs);
  const { rows } = await pool.query(
    `SELECT (SELECT COUNT(*) FROM chunks) AS chunks, (SELECT COUNT(*) FROM entities) AS entities,
            (SELECT COUNT(*) FROM relations) AS relations`
  );
  console.log("5.   Saved:", rows[0]);
} finally {
  await pool.end();
}
