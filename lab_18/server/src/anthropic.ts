/**
 * Claude managed agents, called with fetch (no SDK):
 *  POST /v1/deployments/:id/run   → starts a session (empty body)
 *  GET  /v1/sessions/:id/events   → poll until the agent stops, then read agent.message
 */
import "dotenv/config";

const API = "https://api.anthropic.com";
const POLL_MS = 2_000;
const TIMEOUT_MS = 4 * 60 * 1000;

export const config = {
  PORT: Number(process.env.PORT ?? 3018),
  ANTHROPIC_API_KEY: (process.env.ANTHROPIC_API_KEY ?? "").trim(),
  DEPLOYMENT_ID: (process.env.DEPLOYMENT_ID ?? "depl_01GtbDTy7YhUT7RLCBaa6uyn").trim(),
  AGENT_ID: (process.env.AGENT_ID ?? "agent_01M4QjsHg3cWbEiz7bzjynxg").trim(),
};

export class AgentError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export type RunResult = {
  runId: string;
  sessionId: string;
  agentId: string;
  text: string;
  stopReason: string;
};

type DeploymentRun = {
  id?: string;
  session_id?: string | null;
  agent?: { id?: string };
  error?: { type?: string; message?: string } | null;
};

type ContentBlock = { type?: string; text?: string };

type SessionEvent = {
  id?: string;
  type?: string;
  content?: ContentBlock[];
  stop_reason?: { type?: string };
  error?: { type?: string; message?: string } | string;
};

type EventPage = {
  data?: SessionEvent[];
  next_page?: string | null;
};

const headers = () => ({
  Authorization: `Bearer ${config.ANTHROPIC_API_KEY}`,
  "anthropic-version": "2026-10-21",
  "anthropic-beta": "managed-agents-2026-04-01",
});

function requireKey() {
  if (!config.ANTHROPIC_API_KEY) {
    throw new AgentError("ANTHROPIC_API_KEY is missing — copy .env.example to .env and fill it in.", 500);
  }
}

async function anthropic(path: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(`${API}${path}`, init);
  if (!res.ok) {
    const body = (await res.text()).trim();
    const status = res.status >= 400 && res.status < 500 ? res.status : 502;
    throw new AgentError(body || `Anthropic ${res.status}`, status);
  }
  return res;
}

function messageText(event: SessionEvent): string {
  return (event.content ?? [])
    .filter((block) => block.type === "text" && block.text)
    .map((block) => block.text)
    .join("");
}

function errorText(error: SessionEvent["error"]): string {
  if (!error) return "session error";
  if (typeof error === "string") return error;
  return error.message || error.type || "session error";
}

/** Trigger the deployment, then wait until the session stops and return the agent's text. */
export async function runDeployment(): Promise<RunResult> {
  requireKey();

  const runRes = await anthropic(`/v1/deployments/${config.DEPLOYMENT_ID}/run`, {
    method: "POST",
    headers: { ...headers(), "Content-Length": "0" },
  });
  const run = (await runRes.json()) as DeploymentRun;

  if (run.error) {
    throw new AgentError(run.error.message || run.error.type || "deployment run failed", 502);
  }
  if (!run.session_id) {
    throw new AgentError("deployment run returned no session_id", 502);
  }

  const sessionId = run.session_id;
  const seen = new Set<string>();
  const parts: string[] = [];
  const deadline = Date.now() + TIMEOUT_MS;

  while (Date.now() < deadline) {
    let page: string | undefined;
    let stopReason: string | null = null;
    let failed: string | null = null;

    do {
      const query = new URLSearchParams({ order: "asc", limit: "100" });
      if (page) query.set("page", page);
      const pageRes = await anthropic(`/v1/sessions/${sessionId}/events?${query}`, { headers: headers() });
      const body = (await pageRes.json()) as EventPage;

      for (const event of body.data ?? []) {
        if (!event.id || seen.has(event.id)) continue;
        seen.add(event.id);
        if (event.type === "agent.message") {
          const text = messageText(event);
          if (text) parts.push(text);
        } else if (event.type === "session.error") {
          failed = errorText(event.error);
        } else if (event.type === "session.status_idle") {
          stopReason = event.stop_reason?.type ?? "idle";
        } else if (event.type === "session.status_terminated") {
          stopReason = "terminated";
        }
      }
      page = body.next_page ?? undefined;
    } while (page);

    if (failed) throw new AgentError(failed, 502);
    if (stopReason) {
      return {
        runId: run.id ?? "",
        sessionId,
        agentId: run.agent?.id ?? config.AGENT_ID,
        text: parts.join("\n\n"),
        stopReason,
      };
    }

    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }

  throw new AgentError("timed out waiting for the agent to finish", 504);
}
