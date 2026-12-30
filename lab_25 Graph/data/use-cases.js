/**
 * Use cases for `npm run demo` and `npm run check`.
 *
 *  id              name used on the command line
 *  question        what both RAG branches are asked
 *  expected        the correct answer; given to the comparator for grading
 *  why             the lesson this use case teaches
 *  referenceCypher hand-written query whose `answer` column must equal
 *                  `referenceAnswer`; `npm run check` uses it to prove that
 *                  `expected` is still true after you change the data
 *
 * The last two are controls where GraphRAG should NOT have an advantage.
 */
export const useCases = [
  {
    id: "impact",
    name: "Impact analysis",
    question:
      "Globex is shutting down, together with every company it acquired directly or through a chain of acquisitions. Which people currently work at those companies?",
    expected: "Grace and Hassan (Globex), Dana and Ivan (Initech), Nadia (Vandelay, acquired by Initech)",
    why: "The people at Initech and Vandelay are never mentioned next to Globex. The graph follows ACQUIRED edges to any depth, then collects the employees.",
    referenceCypher:
      "MATCH (:Company {name:'Globex'})-[:ACQUIRED*0..]->(c)<-[:WORKS_AT]-(p) RETURN DISTINCT p.name AS answer",
    referenceAnswer: ["Grace", "Hassan", "Dana", "Ivan", "Nadia"],
  },
  {
    id: "vulnerability",
    name: "Security blast radius",
    question:
      "A critical vulnerability was found in Kubernetes. Which people currently work at a company that uses it?",
    expected: "Alice, Bob, Erin and Farid (Acme Corp), Grace and Hassan (Globex), Bar (OpenAI)",
    why: "The answer needs 10 separate facts (3 companies, 7 people), so it cannot fit in the top 4 sentences. The graph returns every match, not the most similar ones.",
    referenceCypher:
      "MATCH (:Technology {name:'Kubernetes'})<-[:USES]-(:Company)<-[:WORKS_AT]-(p) RETURN DISTINCT p.name AS answer",
    referenceAnswer: ["Alice", "Bob", "Erin", "Farid", "Grace", "Hassan", "Bar"],
  },
  {
    id: "path",
    name: "Path finding",
    question: "What is the shortest chain of relationships between Charlie and Alice?",
    expected:
      "3 relationships. Two chains tie, and either is correct: Charlie - Globex - Acme Corp - Alice, or Charlie - Globex - Bob - Alice",
    why: "'Shortest path' is a graph algorithm. Similarity search has no notion of a path or its length.",
    referenceCypher:
      "MATCH p = shortestPath((:Person {name:'Charlie'})-[*..10]-(:Person {name:'Alice'})) RETURN length(p) AS answer",
    referenceAnswer: [3],
  },
  {
    id: "aggregation",
    name: "Aggregation",
    question: "How many people currently work at each company?",
    expected:
      "Acme Corp 4, Globex 2, Initech 2, Hooli 2, Soylent 1, Vandelay 1, Microsoft 1, OpenAI 1",
    why: "Counting needs every matching fact. Top-k retrieval only ever sees k of them, whatever the question.",
    referenceCypher:
      "MATCH (p:Person)-[:WORKS_AT]->(c:Company) WITH c, count(DISTINCT p) AS n RETURN c.name + ' ' + n AS answer",
    referenceAnswer: [
      "Acme Corp 4", "Globex 2", "Initech 2", "Hooli 2",
      "Soylent 1", "Vandelay 1", "Microsoft 1", "OpenAI 1",
    ],
  },
  {
    id: "missing",
    name: "Missing data",
    question: "Which people have no recorded manager?",
    expected: "Bob, Charlie, Dana, Grace, Julia, Lena, Mateo, Nadia, Yonatan, Bar",
    why: "No sentence says 'X has no manager', so there is nothing to retrieve. The graph can query for an edge that does not exist.",
    referenceCypher:
      "MATCH (p:Person) WHERE NOT (p)-[:REPORTS_TO]->() RETURN p.name AS answer",
    referenceAnswer: ["Bob", "Charlie", "Dana", "Grace", "Julia", "Lena", "Mateo", "Nadia", "Yonatan", "Bar"],
  },
  {
    id: "simple-fact",
    name: "Control: simple fact",
    question: "Who founded Globex?",
    expected: "Charlie (in 2018)",
    why: "One sentence holds the whole answer. Both strategies find it, so a graph adds cost without benefit.",
    referenceCypher:
      "MATCH (p:Person)-[:FOUNDED]->(:Company {name:'Globex'}) RETURN p.name AS answer",
    referenceAnswer: ["Charlie"],
  },
  {
    id: "text-detail",
    name: "Control: detail only in text",
    question: "What is the partnership between Acme Corp and Globex about?",
    expected: "Cloud infrastructure",
    why: "The sentence says 'on cloud infrastructure', but nobody modelled that in the graph. A graph only knows what was extracted into it; text keeps everything.",
    referenceCypher:
      "MATCH (:Company {name:'Acme Corp'})-[r:PARTNERS_WITH]->(:Company {name:'Globex'}) RETURN size(keys(r)) AS answer",
    referenceAnswer: [0], // the edge exists but carries no topic
  },
];
