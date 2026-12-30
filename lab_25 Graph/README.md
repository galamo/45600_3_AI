# Lab 34 – RAG: Vector vs Graph

A side-by-side comparison of two retrieval strategies on the same small knowledge
base, orchestrated as a single LangGraph:

```
            ┌─► vectorRag  (TF-IDF cosine over raw sentences) ─┐
START ──►   │                                                  │──► comparator ──► END
            └─► graphRag   (LLM → Cypher → Neo4j traversal)  ──┘
```


Both branches use the **same OpenRouter LLM** for answer synthesis. The only
thing that changes is *how the context is fetched*.

## Requirements

- Node.js ≥ 20
- Docker (for Neo4j)
- An OpenRouter API key (https://openrouter.ai)

## Quick start

```bash
cp .env.example .env       # first time only, then fill in OPENROUTER_API_KEY
npm install
npm run setup              # start Neo4j and load the data
npm run check              # free: verify the data, see what vector search finds
npm run demo               # run every use case and print a summary table
```

## Commands

| Command | What it does | Calls the LLM? |
|---|---|---|
| `npm run setup` | Starts Neo4j, waits until it is ready, loads the data | No |
| `npm run list` | Lists the use cases and their ids | No |
| `npm run check` | Verifies the expected answers against the graph and shows the sentences vector search retrieves | No |
| `npm run demo` | Runs all use cases and prints a summary table | Yes, 4 calls per use case |
| `npm run demo -- impact path` | Runs only the use cases you name | Yes |
| `npm start -- "Your question"` | Asks one question of your own | Yes |
| `npm run ingest` | Wipes the lab's Neo4j database and reloads the data | No |
| `npm run graph` | Regenerates `knowledge-graph.html` and `.mmd` | No |
| `npm run down` | Stops Neo4j, keeps the data | No |
| `npm run reset` | Stops Neo4j and deletes its data | No |

To see the graph, open `knowledge-graph.html`, or use Neo4j Browser at
http://localhost:7474 (user `neo4j`, password `neo4jpassword`).

## Use cases

| Id | Question type | Expected winner | Why |
|---|---|---|---|
| `impact` | Who is affected if Globex and its acquisitions close? | Graph | Follows `ACQUIRED` to any depth, then finds employees |
| `vulnerability` | Who works at a company using Kubernetes? | Graph | Needs 10 facts; vector search returns 4 sentences |
| `path` | Shortest chain between Charlie and Alice? | Graph | Shortest path is a graph algorithm |
| `aggregation` | How many people work at each company? | Graph | Counting needs every fact, not the most similar ones |
| `missing` | Who has no recorded manager? | Graph | No sentence states what is absent |
| `simple-fact` | Who founded Globex? | Tie | One sentence holds the answer |
| `text-detail` | What is the Acme/Globex partnership about? | Vector | The topic was never modelled in the graph |

LLM answers and grades can vary between runs. `npm run check` does not.

## The benefit of GraphRAG

Vector RAG finds text that **resembles the question**. GraphRAG follows **how
facts are connected**, so it can traverse, count, find paths and detect what is
missing.

The cost: someone must build and maintain the graph, a wrong Cypher query gives
a wrong answer, and anything not modelled in the graph is lost. Many real
systems combine both.

This lab's vector side uses TF-IDF on purpose. Real embeddings would match
meaning better, but top-k search still would not count or traverse.

## Add your own use case

1. Add facts to `facts` in `data/sentences.js`. Each entry holds the sentence and its graph edges.
2. If you used a new label or relationship type, describe it in `SCHEMA` in `src/agents/graph-rag-agent.js`.
3. Add an entry to `data/use-cases.js`.
4. Run `npm run ingest`, `npm run check`, then `npm run demo -- your-id`.
5. Run `npm run graph` to update the pictures.

## Layout

```
data/sentences.js          ← shared knowledge base (text + triples)
data/use-cases.js          ← demo questions, expected answers, reference queries
knowledge-graph.html       ← visual graph of those triples
knowledge-graph.mmd        ← Mermaid source for the same graph
src/vector-store.js        ← in-memory TF-IDF cosine retriever
src/graph-store.js         ← Neo4j driver wrapper
src/ingest.js              ← loads the graph into Neo4j
src/check.js               ← verifies the use cases without the LLM
src/build-graph-view.js    ← regenerates the graph pictures
src/agents/vector-rag-agent.js
src/agents/graph-rag-agent.js
src/graph/orchestrator.js  ← LangGraph wiring both branches in parallel
index.js                   ← CLI entry
```

## Cleanup

```bash
npm run down       # stop Neo4j, keep data
npm run reset      # stop Neo4j and wipe the volume
```
