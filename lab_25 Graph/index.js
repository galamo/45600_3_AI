/**
 * Lab 34 — RAG: Vector vs Graph
 *
 * Usage:
 *   npm start -- "Your question here"    ask one question
 *   npm run list                         list the use cases (no LLM calls)
 *   npm run demo                         run every use case + summary table
 *   npm run demo -- impact path          run only some use cases
 *
 * Requires:
 *   - OPENROUTER_API_KEY in .env
 *   - Neo4j running and loaded (npm run setup)
 */
import dotenv from "dotenv";
dotenv.config({ quiet: true });
import { createGraphStore } from "./src/graph-store.js";
import { createRagGraph } from "./src/graph/orchestrator.js";
import { useCases } from "./data/use-cases.js";

const args = process.argv.slice(2);

if (args[0] === "--list") {
  for (const uc of useCases) console.log(`${uc.id.padEnd(14)} ${uc.name}\n${" ".repeat(15)}${uc.question}\n`);
  console.log("Run one with:  npm run demo -- <id>");
  process.exit(0);
}

const demo = args[0] === "--demo";
const ids = demo ? args.slice(1) : [];
const unknown = ids.filter((id) => !useCases.some((uc) => uc.id === id));
if (unknown.length) {
  console.error(`Unknown use case: ${unknown.join(", ")}`);
  console.error(`Available: ${useCases.map((uc) => uc.id).join(", ")}`);
  process.exit(1);
}

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  console.error("Missing OPENROUTER_API_KEY in .env");
  process.exit(1);
}

const model = process.env.LLM_MODEL || "openai/gpt-4o-mini";
const uri = process.env.NEO4J_URI || "bolt://localhost:7687";
const user = process.env.NEO4J_USER || "neo4j";
const password = process.env.NEO4J_PASSWORD || "neo4jpassword";

const graphStore = createGraphStore({ uri, user, password });
const { graph } = createRagGraph({ apiKey, model, graphStore });

const hr = (label) => console.log(`\n${"─".repeat(8)} ${label} ${"─".repeat(Math.max(0, 40 - label.length))}`);

const ask = (userQuery, expected) => graph.invoke({ userQuery, expected });

function printResult(out) {
  hr("Vector RAG context (top-k sentences)");
  console.log(out.vectorContext);
  hr("Vector RAG answer");
  console.log(out.vectorAnswer);

  hr("Graph RAG — generated Cypher");
  console.log(out.graphCypher);
  hr("Graph RAG — query result");
  console.log(out.graphContext);
  hr("Graph RAG answer");
  console.log(out.graphAnswer);

  hr("Comparison");
  console.log(out.comparison);
}

const SCORE = { WRONG: 0, PARTIAL: 1, CORRECT: 2 };
function winner({ vectorGrade, graphGrade }) {
  const v = SCORE[vectorGrade], g = SCORE[graphGrade];
  if (v === undefined || g === undefined) return "?";
  return v === g ? "Tie" : g > v ? "Graph" : "Vector";
}

const PARALLEL = 4; // use cases in flight at once; lower it if you hit rate limits

async function runDemo(selected) {
  console.log(`\nRunning ${selected.length} use case(s), up to ${PARALLEL} at a time...`);
  const results = new Array(selected.length);
  let next = 0;
  const worker = async () => {
    while (next < selected.length) {
      const i = next++;
      const { id, question, expected } = selected[i];
      // Keep errors as results so one failed call doesn't lose the others.
      results[i] = await ask(question, expected).then((out) => ({ out }), (error) => ({ error }));
      console.log(`  ${results[i].error ? "failed" : "done"}: ${id}`);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  const summary = [];
  for (const [i, uc] of selected.entries()) {
    console.log(`\n${"═".repeat(60)}\n[${i + 1}/${selected.length}] ${uc.name} (${uc.id})`);
    console.log(`Question: ${uc.question}\nExpected: ${uc.expected}`);
    const { out, error } = results[i];
    if (out) {
      printResult(out);
      summary.push({ "Use case": uc.name, Vector: out.vectorGrade, Graph: out.graphGrade, Winner: winner(out) });
    } else {
      console.error("\nError:", error.message);
      summary.push({ "Use case": uc.name, Vector: "ERROR", Graph: "ERROR", Winner: "?" });
      process.exitCode = 1;
    }
    hr("The lesson");
    console.log(uc.why);
  }
  console.log(`\n${"═".repeat(60)}\nSUMMARY (graded by ${model})`);
  console.table(summary);
}

console.log("Lab 34 — RAG: Vector vs Graph");
console.log(`Model:  ${model}`);
console.log(`Neo4j:  ${uri}`);

try {
  const [{ n }] = await graphStore.run("MATCH (n) RETURN count(n) AS n");
  if (!n) throw new Error("The graph is empty. Run: npm run ingest");

  if (demo) {
    await runDemo(ids.length ? useCases.filter((uc) => ids.includes(uc.id)) : useCases);
  } else {
    const userQuery =
      args.join(" ").trim() ||
      "What is the capital of the country where Dana's employer is based?";
    console.log(`Query:  ${userQuery}`);
    printResult(await ask(userQuery));
  }
} catch (err) {
  console.error("\nError:", err.message);
  if (/connect|ECONNREFUSED/i.test(err.message)) console.error("Is Neo4j running? Try: npm run setup");
  process.exitCode = 1;
} finally {
  await graphStore.close();
}
