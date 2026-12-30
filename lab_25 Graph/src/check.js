/**
 * Checks the use cases WITHOUT calling the LLM (free, no API key needed):
 *
 *  1. runs each hand-written reference query and compares it with the expected answer
 *  2. prints the sentences that vector retrieval would hand to the LLM
 *
 * Run:  npm run check
 */
import dotenv from "dotenv";
dotenv.config({ quiet: true });
import { createGraphStore } from "./graph-store.js";
import { VectorStore } from "./vector-store.js";
import { TOP_K } from "./agents/vector-rag-agent.js";
import { sentences } from "../data/sentences.js";
import { useCases } from "../data/use-cases.js";

const store = createGraphStore({
  uri: process.env.NEO4J_URI || "bolt://localhost:7687",
  user: process.env.NEO4J_USER || "neo4j",
  password: process.env.NEO4J_PASSWORD || "neo4jpassword",
});
const vectors = new VectorStore();
vectors.add(sentences);

const key = (values) => JSON.stringify(values.map(String).sort());
let failed = 0;

try {
  for (const uc of useCases) {
    const rows = await store.run(uc.referenceCypher);
    const actual = rows.map((r) => r.answer);
    const ok = key(actual) === key(uc.referenceAnswer);
    if (!ok) failed++;

    console.log(`\n${ok ? "PASS" : "FAIL"}  ${uc.id} — ${uc.question}`);
    console.log(`  Graph (reference query): ${actual.join(", ") || "(no rows)"}`);
    if (!ok) console.log(`  Expected:                ${uc.referenceAnswer.join(", ")}`);
    console.log(`  Vector (top ${TOP_K} of ${sentences.length} sentences):`);
    const hits = vectors.search(uc.question, TOP_K);
    if (!hits.length) console.log("    (no matches)");
    for (const h of hits) console.log(`    ${h.score.toFixed(2)}  ${h.text}`);
  }
  console.log(`\n${useCases.length - failed}/${useCases.length} use cases match the graph.`);
  if (failed) {
    console.log("Run `npm run ingest`. If it still fails, update data/use-cases.js to match your data.");
    process.exitCode = 1;
  }
} catch (err) {
  console.error("\nCheck failed:", err.message);
  if (/connect|ECONNREFUSED/i.test(err.message)) console.error("Is Neo4j running? Try: npm run setup");
  process.exitCode = 1;
} finally {
  await store.close();
}
