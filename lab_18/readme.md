# Lab 18 — Claude managed agent

A page that asks a local Node server to run a Claude managed-agent deployment, then shows the agent's reply. The API key stays on the server.

## Run

```bash
cd lab_18/server
cp .env.example .env        # set ANTHROPIC_API_KEY
npm install
npm run dev                 # builds ui/app.ts → public/app.js, starts http://localhost:3018
```

Open http://localhost:3018 and click **Run**. The button stays disabled until the agent finishes.

## What happens

`POST /v1/deployments/:id/run` starts a session. It does not return the reply. The server polls `GET /v1/sessions/:id/events` until the session is idle, terminated, or errors, then sends the `agent.message` text back to the page. The prompt is the deployment's own initial message.

| Var | Role |
|---|---|
| `ANTHROPIC_API_KEY` | Bearer token for `https://api.anthropic.com` |
| `DEPLOYMENT_ID` | Deployment that `POST /run` triggers |
| `AGENT_ID` | Shown in the header. The run is keyed by the deployment. |

## API

| Route | Out |
|---|---|
| `POST /api/run` | `{ runId, sessionId, agentId, text, stopReason }` or `{ error }` |

Polling waits up to 4 minutes, checking every 2 seconds.
