/**
 * The ontology: which kinds of entities and relations may enter the graph.
 * A small, fixed list keeps the LLM from inventing ten names for one relation.
 */
export const ENTITY_TYPES = ["Vendor", "Database", "Service", "Customer", "Team", "Person", "Incident"] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export const RELATION_TYPES = [
  "HOSTS", "STORES_DATA_IN", "DEPENDS_ON", "USES", "OWNS", "LEADS", "CAUSED_BY",
] as const;
export type RelationType = (typeof RELATION_TYPES)[number];

/** The direction of each relation: from → to. */
export const RELATION_RULES: Record<RelationType, { from: EntityType; to: EntityType }> = {
  HOSTS: { from: "Vendor", to: "Database" },
  STORES_DATA_IN: { from: "Service", to: "Database" },
  DEPENDS_ON: { from: "Service", to: "Service" },
  USES: { from: "Customer", to: "Service" },
  OWNS: { from: "Team", to: "Service" },
  LEADS: { from: "Person", to: "Team" },
  CAUSED_BY: { from: "Incident", to: "Database" },
};

/**
 * Entity resolution: different spellings of one name must give the same key.
 * "The Payments Service", "payments service" and "Payments" → "payments".
 */
export function entityKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/^(the|team|incident)\s+/, "")
    .replace(/\s+(service|team|database)$/, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}
