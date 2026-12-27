/**
 * One Postgres database, two kinds of data:
 *   chunks                          → used by both pipelines (vector search)
 *   entities, relations, mentions   → used only by GraphRAG
 */
import pg from "pg";
import { config } from "./config.js";

export const pool = new pg.Pool({ connectionString: config.DATABASE_URL });

/** pgvector reads a vector from text that looks like "[0.1,0.2,...]". */
export const toVector = (values: number[]) => `[${values.join(",")}]`;

/** Drops and creates the lab's tables, so every ingest starts clean. */
export async function resetSchema(client: pg.PoolClient): Promise<void> {
  await client.query(`
    CREATE EXTENSION IF NOT EXISTS vector;
    DROP TABLE IF EXISTS mentions, relations, entities, chunks;

    -- Vector RAG: a piece of text and its embedding.
    CREATE TABLE chunks (
      id        SERIAL PRIMARY KEY,
      source    TEXT NOT NULL,
      content   TEXT NOT NULL,
      embedding VECTOR(${config.EMBEDDING_DIMENSION}) NOT NULL
    );

    -- Graph nodes. "key" is the normalized name, so "Ledger DB" and "LedgerDB" are one node.
    CREATE TABLE entities (
      id   SERIAL PRIMARY KEY,
      type TEXT NOT NULL,
      key  TEXT NOT NULL,
      name TEXT NOT NULL,
      UNIQUE (type, key)
    );

    -- Graph edges. chunk_id remembers which text the fact came from.
    CREATE TABLE relations (
      id        SERIAL PRIMARY KEY,
      source_id INT NOT NULL REFERENCES entities(id),
      type      TEXT NOT NULL,
      target_id INT NOT NULL REFERENCES entities(id),
      chunk_id  INT NOT NULL REFERENCES chunks(id),
      UNIQUE (source_id, type, target_id)
    );
    CREATE INDEX ON relations (source_id);
    CREATE INDEX ON relations (target_id);

    -- Which chunk talks about which entity.
    CREATE TABLE mentions (
      chunk_id  INT NOT NULL REFERENCES chunks(id),
      entity_id INT NOT NULL REFERENCES entities(id),
      PRIMARY KEY (chunk_id, entity_id)
    );
  `);
}
