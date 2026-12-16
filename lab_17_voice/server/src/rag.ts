import { Pool } from "pg";
import { config, embed } from "./openrouter.js";

export const pricingDb = new Pool({
  connectionString: process.env.DATABASE_URL ?? "postgres://lab17:lab17@127.0.0.1:5435/lab17_voice",
  connectionTimeoutMillis: 3_000,
});
pricingDb.on("error", (err) => console.error("Pricing database connection lost:", err.message));

/** One complete price line per chunk; keep its category for retrieval. */
export function chunkPricing(text: string): string[] {
  const chunks: string[] = [];
  let section = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim().replace(/\s+/g, " ");
    const heading = /^#{1,2} (.+)$/.exec(line);
    if (heading) section = heading[1].replace(/^Main title: /i, "");
    else if (line) chunks.push(section ? `${section}: ${line}` : line);
  }
  return chunks;
}

export async function ingestPricing(text: string): Promise<number> {
  const chunks = chunkPricing(text);
  if (!chunks.length) throw new Error("The pricing document is empty.");
  const vectors: string[] = [];
  for (let i = 0; i < chunks.length; i += 64) {
    vectors.push(...(await embed(chunks.slice(i, i + 64))).map((vector) => JSON.stringify(vector)));
  }

  // Replace the previous import atomically. Failed embeddings or inserts leave it intact.
  const client = await pricingDb.connect();
  try {
    await client.query("BEGIN");
    await client.query("LOCK TABLE pricing_chunks IN SHARE ROW EXCLUSIVE MODE");
    await client.query("DELETE FROM pricing_chunks");
    await client.query(
      `INSERT INTO pricing_chunks (position, content, embedding_model, embedding)
       SELECT n, content, $1, embedding::vector
       FROM unnest($2::text[], $3::text[]) WITH ORDINALITY AS chunks(content, embedding, n)`,
      [config.EMBEDDING_MODEL, chunks, vectors],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return chunks.length;
}

export async function retrievePricing(question: string): Promise<string[]> {
  const [vector] = await embed([question]);
  // An exact cosine search is sufficient for the small price list.
  const { rows } = await pricingDb.query<{ content: string }>(
    `SELECT content FROM pricing_chunks
     WHERE embedding_model = $1
     ORDER BY embedding <=> $2::vector, position
     LIMIT 8`,
    [config.EMBEDDING_MODEL, JSON.stringify(vector)],
  );
  return rows.map(({ content }) => content);
}
