import { readdirSync, readFileSync } from "node:fs";

export interface Job {
  title: string;
  tool: string;
  credits: number;
  sends: string[];
  prompt?: string;
  texture_prompt?: string;
  reference?: string;
  settings: Record<string, unknown>;
}

const folder = new URL("../jobs/", import.meta.url);

export function loadJobs(): Job[] {
  return readdirSync(folder).filter((f) => f.endsWith(".json")).sort()
    .map((file) => JSON.parse(readFileSync(new URL(file, folder), "utf8")) as Job);
}
