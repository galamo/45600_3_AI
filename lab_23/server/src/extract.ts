/** GraphRAG ingestion, the special step: an LLM reads a chunk and returns entities and relations. */
import { z } from "zod";
import { chatModel } from "./models.js";
import {
  ENTITY_TYPES, RELATION_RULES, RELATION_TYPES, entityKey,
  type EntityType, type RelationType,
} from "./ontology.js";

const Extraction = z.object({
  entities: z.array(z.object({ name: z.string(), type: z.enum(ENTITY_TYPES) })),
  relations: z.array(z.object({ source: z.string(), type: z.enum(RELATION_TYPES), target: z.string() })),
});

export interface Entity { name: string; type: EntityType }
export interface Relation { source: Entity; type: RelationType; target: Entity }
export interface Graph { entities: Entity[]; relations: Relation[]; dropped: string[] }

const rules = RELATION_TYPES.map(
  (type) => `- ${RELATION_RULES[type].from} ${type} ${RELATION_RULES[type].to}`
).join("\n");

const SYSTEM_PROMPT = `You extract a knowledge graph from a text.

Entity types: ${ENTITY_TYPES.join(", ")}.
Allowed relations, always in this direction:
${rules}

Rules:
1. Extract only named entities and facts that the text states. Never guess.
2. Copy each name from the text in full, for example "Payments Service".
3. Every relation must connect two names from your entities list.
4. General words such as "customers" or "a vendor" are not entities.
5. If there is nothing to extract, return empty lists.`;

const extractor = chatModel.withStructuredOutput(Extraction, { name: "knowledge_graph", method: "jsonSchema" });

/** Extracts the graph of one chunk and checks it against the ontology. */
export async function extractGraph(text: string): Promise<Graph> {
  const raw = await extractor.invoke([
    { role: "system", content: SYSTEM_PROMPT },
    { role: "user", content: text },
  ]);

  const byKey = new Map<string, Entity>(raw.entities.map((e) => [entityKey(e.name), e]));
  const relations: Relation[] = [];
  const dropped: string[] = [];

  for (const r of raw.relations) {
    const source = byKey.get(entityKey(r.source));
    const target = byKey.get(entityKey(r.target));
    const { from, to } = RELATION_RULES[r.type];
    if (source?.type === from && target?.type === to) {
      relations.push({ source, type: r.type, target });
    } else if (source?.type === to && target?.type === from) {
      relations.push({ source: target, type: r.type, target: source }); // the LLM swapped the direction
    } else {
      dropped.push(`${r.source} ${r.type} ${r.target}`);
    }
  }
  return { entities: [...byKey.values()], relations, dropped };
}
