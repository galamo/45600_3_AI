import { readFile } from "node:fs/promises";
import { ingestPricing, pricingDb } from "./rag.js";

try {
  const document = new URL("../../../lab_7_RAG/data/pricing.txt", import.meta.url);
  const count = await ingestPricing(await readFile(document, "utf8"));
  console.log(`Ingested ${count} pricing entries into PostgreSQL.`);
} catch (err) {
  console.error("Pricing ingest failed:", (err as Error).message);
  process.exitCode = 1;
} finally {
  await pricingDb.end();
}
