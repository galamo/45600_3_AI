import type { RunnableConfig } from "@langchain/core/runnables";

// The user id comes from the run config (set by the server from the JWT), never from the model.
export function userIdFrom(config: RunnableConfig | undefined): number {
  const id = Number(config?.configurable?.userId);
  if (!Number.isInteger(id) || id <= 0) throw new Error("No authenticated user in run config");
  return id;
}
