/**
 * Express server:
 *  POST /api/run  → runs the managed-agent deployment and returns the agent's text
 *  static public/ → the Run page
 */
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AgentError, config, runDeployment } from "./anthropic.js";

const app = express();
app.use(express.static(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public")));

app.post("/api/run", async (_req, res) => {
  try {
    res.json(await runDeployment());
  } catch (err) {
    const status = err instanceof AgentError ? err.status : 502;
    const message = err instanceof Error ? err.message : "request failed";
    console.error(message);
    res.status(status).json({ error: message });
  }
});

const server = app.listen(config.PORT, () => {
  console.log(`Lab 18 managed agent → http://localhost:${config.PORT}`);
  console.log(`deployment=${config.DEPLOYMENT_ID}  agent=${config.AGENT_ID}`);
});

// The poll loop can take up to 4 minutes. This is socket inactivity, not the request parse timeout.
server.timeout = 0;
