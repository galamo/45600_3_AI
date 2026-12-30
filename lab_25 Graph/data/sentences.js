/**
 * Knowledge base used by BOTH retrievers.
 *
 * Every fact is written once, as a sentence plus the graph edge(s) it means:
 *
 *  - `sentences` is what the vector store sees: flat natural-language text.
 *  - `triples`   is what the graph store sees: typed (subject, predicate, object) edges.
 *
 * To add a fact, add one entry to `facts`. If you use a new label or
 * relationship type, also describe it in SCHEMA (src/agents/graph-rag-agent.js),
 * then run `npm run ingest`.
 *
 * Two sentences deliberately say more than their edge does (the topic of the
 * Acme/Globex partnership and of the Dana/Alice project). That detail exists
 * only in the text, which is what the "text-detail" use case demonstrates.
 *
 * All facts are fictional teaching data, including those that use the names of
 * real companies.
 */

const person = (name) => ({ label: "Person", name });
const company = (name) => ({ label: "Company", name });
const city = (name) => ({ label: "City", name });
const country = (name) => ({ label: "Country", name });
const tech = (name) => ({ label: "Technology", name });

const edge = (s, p, o, props) => ({ s, p, o, ...(props && { props }) });
const fact = (text, ...edges) => ({ text, edges });

const worksAt = (who, where, role) => edge(person(who), "WORKS_AT", company(where), { role });
const cto = (who, where) => [
  edge(person(who), "CTO_OF", company(where)),
  worksAt(who, where, "CTO"),
];
const reportsTo = (who, boss) =>
  fact(`${who} reports to ${boss}.`, edge(person(who), "REPORTS_TO", person(boss)));
const uses = (who, what) =>
  fact(`${who} uses ${what}.`, edge(company(who), "USES", tech(what)));
const basedIn = (who, where, nation) =>
  fact(
    `${who} is based in ${where}, ${nation}.`,
    edge(company(who), "BASED_IN", city(where)),
    edge(city(where), "LOCATED_IN", country(nation))
  );
const capitalOf = (where, nation) =>
  fact(
    `${where} is the capital of ${nation}.`,
    edge(city(where), "CAPITAL_OF", country(nation)),
    edge(city(where), "LOCATED_IN", country(nation))
  );
const acquired = (buyer, target, year) =>
  fact(`${buyer} acquired ${target} in ${year}.`, edge(company(buyer), "ACQUIRED", company(target), { year }));

export const facts = [
  // --- Acme Corp
  fact("Alice is a senior software engineer at Acme Corp.", worksAt("Alice", "Acme Corp", "Senior Software Engineer")),
  fact("Bob is the CTO of Acme Corp.", ...cto("Bob", "Acme Corp")),
  fact("Alice reports to Bob at Acme Corp.", edge(person("Alice"), "REPORTS_TO", person("Bob"))),
  fact("Erin is a DevOps engineer at Acme Corp.", worksAt("Erin", "Acme Corp", "DevOps Engineer")),
  reportsTo("Erin", "Bob"),
  fact("Farid is a security analyst at Acme Corp.", worksAt("Farid", "Acme Corp", "Security Analyst")),
  reportsTo("Farid", "Erin"),
  fact("Acme Corp is headquartered in Berlin.", edge(company("Acme Corp"), "HEADQUARTERED_IN", city("Berlin"))),
  fact("Acme Corp partners with Globex on cloud infrastructure.", edge(company("Acme Corp"), "PARTNERS_WITH", company("Globex"))),
  uses("Acme Corp", "Kubernetes"),
  uses("Acme Corp", "PostgreSQL"),

  // --- Globex
  fact("Charlie founded Globex in 2018.", edge(person("Charlie"), "FOUNDED", company("Globex"), { year: 2018 })),
  fact("Bob previously worked at Globex as a principal engineer.", edge(person("Bob"), "WORKED_AT", company("Globex"), { role: "Principal Engineer", past: true })),
  fact("Grace is the CTO of Globex.", ...cto("Grace", "Globex")),
  fact("Hassan is a backend engineer at Globex.", worksAt("Hassan", "Globex", "Backend Engineer")),
  reportsTo("Hassan", "Grace"),
  basedIn("Globex", "Hamburg", "Germany"),
  acquired("Globex", "Initech", 2023),
  uses("Globex", "Kubernetes"),
  uses("Globex", "Kafka"),

  // --- Initech
  basedIn("Initech", "Munich", "Germany"),
  fact("Dana is a data scientist at Initech.", worksAt("Dana", "Initech", "Data Scientist")),
  fact("Dana collaborates with Alice on a joint research project.", edge(person("Dana"), "COLLABORATES_WITH", person("Alice"))),
  fact("Ivan is a machine learning engineer at Initech.", worksAt("Ivan", "Initech", "Machine Learning Engineer")),
  reportsTo("Ivan", "Dana"),
  acquired("Initech", "Vandelay", 2024),
  uses("Initech", "Python"),

  // --- Vandelay
  fact("Mateo founded Vandelay in 2015.", edge(person("Mateo"), "FOUNDED", company("Vandelay"), { year: 2015 })),
  fact("Nadia is a data engineer at Vandelay.", worksAt("Nadia", "Vandelay", "Data Engineer")),
  basedIn("Vandelay", "Barcelona", "Spain"),
  uses("Vandelay", "Kafka"),

  // --- Hooli and Soylent
  fact("Julia is the CTO of Hooli.", ...cto("Julia", "Hooli")),
  fact("Kofi is a frontend engineer at Hooli.", worksAt("Kofi", "Hooli", "Frontend Engineer")),
  reportsTo("Kofi", "Julia"),
  fact("Kofi previously worked at Acme Corp as an intern.", edge(person("Kofi"), "WORKED_AT", company("Acme Corp"), { role: "Intern", past: true })),
  basedIn("Hooli", "Paris", "France"),
  acquired("Hooli", "Soylent", 2021),
  uses("Hooli", "Python"),
  fact("Lena is a supply chain analyst at Soylent.", worksAt("Lena", "Soylent", "Supply Chain Analyst")),
  basedIn("Soylent", "Lyon", "France"),
  uses("Soylent", "PostgreSQL"),

  // --- Microsoft and OpenAI (fictional scenario)
  fact("Yonatan works at Microsoft.", edge(person("Yonatan"), "WORKS_AT", company("Microsoft"))),
  fact("Microsoft acquired OpenAI.", edge(company("Microsoft"), "ACQUIRED", company("OpenAI"))),
  fact("Bar works at OpenAI.", edge(person("Bar"), "WORKS_AT", company("OpenAI"))),
  uses("OpenAI", "Kubernetes"),
  uses("OpenAI", "Python"),

  // --- Geography
  capitalOf("Berlin", "Germany"),
  capitalOf("Paris", "France"),
  capitalOf("Madrid", "Spain"),
];

export const sentences = facts.map((f) => f.text);

/** Graph edges, without repeats (e.g. Paris LOCATED_IN France is stated twice). */
export const triples = [
  ...new Map(
    facts.flatMap((f) => f.edges).map((t) => [`${t.s.name}|${t.p}|${t.o.name}`, t])
  ).values(),
];
