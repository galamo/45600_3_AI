# Lab 23 — RAG and GraphRAG, side by side

## Target of this example

Understand what **GraphRAG** is, which problem it solves, and when it is not worth the cost.

The lab runs two pipelines on the same small data set and shows both answers next to each other:

1. **Vector RAG** finds text that is *similar* to the question.
2. **GraphRAG** does the same, and also follows the *connections* between the things in the question.

> GraphRAG is not LangGraph. LangGraph organizes the steps of a program. GraphRAG organizes knowledge as a graph. This lab uses no LangGraph, to keep the two apart.

## Why do we need GraphRAG?

HarborCart is an invented company that runs online shops. Someone asks:

> **Voltis Cloud is down. Which customers are affected?**

No document holds the answer. It is spread over several files:

| File | What it says |
| --- | --- |
| `vendors/voltis-cloud.md` | Voltis Cloud hosts LedgerDB |
| `services/payments.md` | The Payments Service stores its data in LedgerDB |
| `services/checkout.md` | The Checkout Service depends on the Payments Service |
| `services/subscriptions.md` | The Subscriptions Service depends on the Payments Service |
| `customers/oakline-books.md` | Oakline Books uses the Checkout Service |
| `customers/fennick-garden.md` | Fennick Garden uses the Checkout Service |
| `customers/tidewater-coffee.md` | Tidewater Coffee uses the Subscriptions Service |

The answer is **Oakline Books, Fennick Garden and Tidewater Coffee**.

Vector RAG has a problem here. The file about Oakline Books never mentions Voltis Cloud, and nothing in it looks like a question about an outage. Similarity search has no reason to pick it over the other customers. It is needed only because of a **connection**, four steps away.

GraphRAG stores those connections, so it can follow them:

```mermaid
flowchart LR
  V[Voltis Cloud] -->|HOSTS| L[(LedgerDB)]
  P[Payments Service] -->|STORES_DATA_IN| L
  C[Checkout Service] -->|DEPENDS_ON| P
  S[Subscriptions Service] -->|DEPENDS_ON| P
  O[Oakline Books] -->|USES| C
  F[Fennick Garden] -->|USES| C
  T[Tidewater Coffee] -->|USES| S
```

## The words you need

| Word | Meaning | Example |
| --- | --- | --- |
| Entity | A named thing. A node in the graph. | `LedgerDB` |
| Relation | A typed link between two entities. An edge with a direction. | `HOSTS` |
| Fact | Entity, relation, entity. Also called a triple. | `Voltis Cloud -HOSTS-> LedgerDB` |
| Hop | One step along a relation. | Voltis Cloud to LedgerDB is 1 hop |
| Ontology | The list of entity types and relations that we allow. | `src/ontology.ts` |

## The two pipelines

```mermaid
flowchart TB
  subgraph Ingestion
    D[27 Markdown files] --> K[Split into chunks]
    K --> E[Embed each chunk] --> C[(chunks)]
    K --> X[LLM extracts entities and relations] --> G[(entities + relations)]
  end
  subgraph Question
    Q[Question] --> VS[Similar chunks]
    C --> VS
    VS --> A1[Vector RAG answer]
    Q --> SE[Find start entities] --> W[Walk the graph]
    G --> W
    VS --> A2[GraphRAG answer]
    W --> A2
  end
```

| | Vector RAG | GraphRAG |
| --- | --- | --- |
| Ingestion | Split, embed | Split, embed, **one LLM call per chunk to extract facts** |
| Stored in Postgres | `chunks` | `chunks`, `entities`, `relations`, `mentions` |
| Retrieval | Top 4 similar chunks | The same 4 chunks, **plus facts found by walking the graph** |
| Good at | "What does the text say about X?" | "How is X connected to Y?" |
| Weak at | Answers spread over several files | Facts the extraction missed, higher cost |

The comparison is fair because the model, the answer prompt and the chunks are the same. The graph facts are the only difference.

## Run

You need Node.js 20+, Docker, and either an OpenRouter key or [Ollama](https://ollama.com).

```bash
cd lab_23
docker compose up -d --wait

cd server
cp .env.example .env     # set LLM_API_KEY, or switch to the Ollama block
npm install
npm run ingest           # build the chunks and the graph
npm run dev              # http://localhost:3023
```

`npm run compare` asks the four example questions in the terminal and checks each answer for the expected names.

With a local 20B model, ingestion can take several minutes (about 6 on a busy laptop). Embedding is the quick part. Almost all of the time goes to extracting the graph.

Run `npm run ingest` again after you change the data or a model. It drops and rebuilds the four tables of this lab.

## How GraphRAG works, step by step

### 1. Extract the graph (`src/extract.ts`)

An LLM reads each chunk and returns JSON. From this text:

> The Payments Service stores its data in LedgerDB.

it should return:

```json
{
  "entities": [
    { "name": "Payments Service", "type": "Service" },
    { "name": "LedgerDB", "type": "Database" }
  ],
  "relations": [{ "source": "Payments Service", "type": "STORES_DATA_IN", "target": "LedgerDB" }]
}
```

The code then checks every relation against the ontology. `HOSTS` must go from a Vendor to a Database. A reversed relation is turned around, and one that does not fit is dropped and printed.

### 2. Join the pieces (`src/ontology.ts`, `src/ingest.ts`)

Most files add between one and three facts. They become one connected graph only if the same thing is always the same node. `entityKey()` turns "The Payments Service" and "payments" into one key, and a `UNIQUE (type, key)` rule keeps one row per key. This is called **entity resolution**. Without it the graph breaks into islands.

### 3. Find the start entities (`src/graphrag.ts`)

The code looks for entity names in the question. "Voltis Cloud is down" starts at `Voltis Cloud`. If the question names nothing, the start is whatever the most similar chunk mentions.

### 4. Walk the graph (`src/graphrag.ts`)

A graph does not need a special graph database. It is two tables, and Postgres can walk them with a recursive query. This is the core of it:

```sql
WITH RECURSIVE walk AS (
  SELECT id AS entity_id, 0 AS hop, ARRAY[id] AS path
  FROM entities WHERE id = ANY($1)                  -- the start entities
  UNION ALL
  SELECT next.id, walk.hop + 1, walk.path || next.id
  FROM walk
  JOIN relations r   ON walk.entity_id IN (r.source_id, r.target_id)
  JOIN entities next ON next.id IN (r.source_id, r.target_id)
                    AND next.id <> ALL(walk.path)   -- never visit a node twice
  WHERE walk.hop < $2                               -- MAX_HOPS
)
```

The walk follows relations in both directions. To get from LedgerDB to the Payments Service it must go against the arrow.

### 5. Answer (`src/answer.ts`)

The facts go into the prompt as plain lines, next to the chunks:

```txt
Voltis Cloud -HOSTS-> LedgerDB
Payments Service -STORES_DATA_IN-> LedgerDB
Checkout Service -DEPENDS_ON-> Payments Service
Oakline Books -USES-> Checkout Service
```

Each fact also remembers the file it came from. The page shows it, so you can check the source.

## What we measured

Output of `npm run compare` with `gpt-oss:20b` and `nomic-embed-text` on Ollama. The LLM extracted all 29 relations in the data set.

| Question | Hops | Vector RAG | GraphRAG |
| --- | --- | --- | --- |
| Voltis Cloud is down. Which customers are affected? | 4 | Says the connection is missing | Oakline Books, Fennick Garden, Tidewater Coffee |
| Who leads the team that owns the service Tidewater Coffee uses? | 3 | Says the connection is missing | Amir Cohen |
| Which vendor hosts the database behind the Returns Service? | 3 | Says the connection is missing | Brightwave Hosting |
| How many days after delivery can a shopper ask for a refund? | 0 | 45 days | 45 days |

Look at the first question. Vector RAG retrieved the outage policy and three customers, because those texts *sound* like the question. Only one of the three is really affected, and nothing in the text says so.

The last question matters just as much. One file holds the answer, so the graph adds nothing.

This is one run of four questions chosen to show the difference. It is a demonstration, not a benchmark, and other models may give other answers.

## When to use which

**Vector RAG is enough** when each answer sits in one place: policies, manuals, FAQs. It is cheaper and simpler, so start there.

**GraphRAG helps** when questions need several linked facts: impact of an outage, who owns what, supply chains, fraud, medical or legal references.

What GraphRAG costs you:

- **Money and time at ingestion.** Every chunk needs an LLM call, and changed text must be extracted again.
- **Extraction mistakes.** One missing fact breaks every chain that passes through it.
- **Ontology work.** Someone has to decide which entities and relations matter.
- **Too many facts.** Each extra hop can add a lot of noise. `MAX_HOPS` and `MAX_FACTS` limit this.

## Limits of this example

- The data is small and written in clear sentences. Real text is messier and extraction will miss more.
- With `RETRIEVE_K=27`, vector RAG would send every file to the model and could answer too. That works for 27 files, not for 27,000.
- This is *local* GraphRAG: it starts at an entity and walks. Microsoft's GraphRAG can also summarize groups of entities to answer broad questions such as "What are the main risks in all our documents?". That is not included here.

## Exercises

1. Set `MAX_HOPS=2` in `.env`, restart, and ask the Voltis Cloud question. Which part of the answer disappears?
2. Set `RETRIEVE_K=10`. Does vector RAG improve? What happens to the size of the prompt?
3. Add a customer file that uses the Returns Service, ingest again, and ask what happens when Brightwave Hosting is down.
4. Add a `Country` entity type and a `LOCATED_IN` relation to `src/ontology.ts`, and mention countries in the vendor files.

Look inside the graph:

```bash
docker exec lab23-pgvector psql -U postgres -d graphrag_lab23 -c \
  "SELECT s.name, r.type, t.name FROM relations r JOIN entities s ON s.id = r.source_id JOIN entities t ON t.id = r.target_id"
```

## Project layout

```txt
lab_23/
  docker-compose.yml       Postgres 17 + pgvector, port 5436
  server/
    data/                  the invented data set, 27 Markdown files
    public/index.html      the side-by-side page
    src/
      ontology.ts          allowed entities and relations
      extract.ts           LLM: chunk → entities and relations
      ingest.ts            builds the chunks and the graph
      rag.ts               pipeline 1: vector RAG
      graphrag.ts          pipeline 2: vector RAG + graph walk
      answer.ts            the shared last step
      ask.ts               runs both pipelines on one question
      questions.ts         example questions and expected names
      compare.ts           terminal comparison
      server.ts            API and page
      config.ts  db.ts  models.ts
```

## API

| Method | Path | Returns |
| --- | --- | --- |
| POST | `/api/ask` `{ question }` | `{ question, rag, graphRag }`, each with its answer and context |
| GET | `/api/questions` | the example questions |

## Clean up

```bash
docker compose down      # stop the database
docker compose down -v   # stop it and delete its data
```
