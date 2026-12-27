/** Prints both answers for every example question: npm run compare */
import { askBoth } from "./ask.js";
import { pool } from "./db.js";
import { QUESTIONS } from "./questions.js";

function check(answer: string, expected: string[]): string {
  const missing = expected.filter((name) => !answer.includes(name));
  return missing.length ? `missing: ${missing.join(", ")}` : "all expected names are present";
}

try {
  for (const { label, question, expected } of QUESTIONS) {
    const { rag, graphRag } = await askBoth(question);
    console.log(`\n${"=".repeat(80)}\n[${label}] ${question}\nExpected: ${expected.join(", ")}`);
    console.log(`\n--- Vector RAG (${check(rag.answer, expected)})`);
    console.log(`Chunks: ${rag.chunks.map((c) => c.source).join(", ")}\n${rag.answer}`);
    console.log(`\n--- GraphRAG (${check(graphRag.answer, expected)})`);
    console.log(`Start: ${graphRag.startEntities.map((e) => e.name).join(", ") || "none"}; facts: ${graphRag.facts.length}`);
    console.log(graphRag.answer);
  }
} finally {
  await pool.end();
}
