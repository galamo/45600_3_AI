/** Prints every job with its price and the data it sends. It never contacts Meshy. */
import { existsSync } from "node:fs";
import { loadJobs } from "./jobs";

let total = 0;
for (const job of loadJobs()) {
  total += job.credits;
  console.log(`\n${job.title}\n  Tool:    ${job.tool}\n  Credits: about ${job.credits}\n  Sends:   ${job.sends.join(", ")}`);
  if (job.reference) console.log(`  Image:   ${job.reference} ${existsSync(job.reference) ? "(found)" : "(missing: this job cannot run yet)"}`);
}
console.log(`\nAll jobs: about ${total} credits. Text body and rotor only: about 20.`);
console.log("Prices from docs.meshy.ai/en/api/pricing on 27 December 2026. Nothing was sent and nothing was charged.");
