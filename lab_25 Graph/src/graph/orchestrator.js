/**
 * LangGraph wiring:
 *
 *            ┌─► vectorRag ─┐
 *   START ──►│              ├─► comparator ─► END
 *            └─► graphRag  ─┘
 *
 * The two RAG branches share the user query but write to disjoint state keys
 * so they can run in parallel. The comparator sees each branch's answer AND the
 * evidence behind it, grades both, and explains the difference.
 */
import { StateGraph, Annotation, START, END } from "@langchain/langgraph";
import { ChatOpenAI } from "@langchain/openai";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { VectorRagAgent } from "../agents/vector-rag-agent.js";
import { GraphRagAgent } from "../agents/graph-rag-agent.js";

const State = Annotation.Root({
  userQuery: Annotation(),
  expected: Annotation(),        // optional: correct answer, used only for grading
  vectorContext: Annotation(),
  vectorAnswer: Annotation(),
  graphCypher: Annotation(),
  graphContext: Annotation(),
  graphAnswer: Annotation(),
  comparison: Annotation(),
  vectorGrade: Annotation(),     // CORRECT | PARTIAL | WRONG | UNKNOWN
  graphGrade: Annotation(),
});

/** Reads e.g. "GRAPH: PARTIAL" (with or without markdown bold) from the comparison. */
function readGrade(text, name) {
  const m = text.match(new RegExp(`^\\W*${name}\\W+(CORRECT|PARTIAL|WRONG)\\b`, "im"));
  return m ? m[1].toUpperCase() : "UNKNOWN";
}

export function createRagGraph({ apiKey, model, graphStore }) {
  const vectorAgent = new VectorRagAgent({ apiKey, model });
  const graphAgent = new GraphRagAgent({ apiKey, model, graphStore });

  const comparatorLlm = new ChatOpenAI({
    modelName: model,
    temperature: 0,
    configuration: { baseURL: "https://openrouter.ai/api/v1", apiKey },
  });

  const compare = async (state) => {
    const sys = new SystemMessage(
      "You compare two answers to the same question, produced by two retrieval " +
      "strategies: vector search (top-k most similar sentences, TF-IDF) and graph " +
      "traversal (a Cypher query on Neo4j). You see the evidence each one retrieved.\n\n" +
      "Start with exactly these two lines, choosing one grade for each:\n" +
      "VECTOR: CORRECT|PARTIAL|WRONG\n" +
      "GRAPH: CORRECT|PARTIAL|WRONG\n" +
      "Grade against the expected answer if there is one, otherwise against the evidence. " +
      "PARTIAL means some of the expected facts are present; WRONG means none are, " +
      "the answer is false, or it says it cannot answer. " +
      "Extra correct detail does not lower a grade, but a false statement (such as a wrong " +
      "total or a reversed relationship) makes an otherwise correct answer PARTIAL.\n\n" +
      "Then write 2-4 short bullets: name the specific facts each answer missed, and " +
      "explain from the evidence shown why that retrieval strategy caused it. " +
      "Do not favour either strategy: a tie or a vector win is a valid result."
    );
    const human = new HumanMessage(
      `Question: ${state.userQuery}\n` +
      (state.expected ? `Expected answer: ${state.expected}\n` : "") +
      "\n" +
      `--- Vector RAG: retrieved sentences ---\n${state.vectorContext}\n` +
      `--- Vector RAG: answer ---\n${state.vectorAnswer}\n\n` +
      `--- Graph RAG: Cypher ---\n${state.graphCypher}\n` +
      `--- Graph RAG: result rows ---\n${state.graphContext}\n` +
      `--- Graph RAG: answer ---\n${state.graphAnswer}`
    );
    const resp = await comparatorLlm.invoke([sys, human]);
    const comparison = typeof resp.content === "string" ? resp.content : String(resp.content);
    return {
      comparison,
      vectorGrade: readGrade(comparison, "VECTOR"),
      graphGrade: readGrade(comparison, "GRAPH"),
    };
  };

  const graph = new StateGraph(State)
    .addNode("vectorRag", (s) => vectorAgent.run(s))
    .addNode("graphRag",  (s) => graphAgent.run(s))
    .addNode("comparator", compare)
    .addEdge(START, "vectorRag")
    .addEdge(START, "graphRag")
    .addEdge("vectorRag", "comparator")
    .addEdge("graphRag", "comparator")
    .addEdge("comparator", END)
    .compile();

  return { graph };
}
