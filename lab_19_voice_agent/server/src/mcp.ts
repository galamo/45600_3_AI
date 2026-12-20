/**
 * MCP client bridge to `lab_9_ticket_management_mcp` (Streamable HTTP transport).
 *
 * - Authenticates via POST /auth (or uses a pre-minted MCP_TOKEN) to obtain a JWT.
 * - Connects to http://localhost:3300/mcp with `Authorization: Bearer <jwt>`.
 * - Discovers the exposed MCP tools (`get_ticket`, `get_users`, `create_ticket`, ...)
 *   and wraps them as LangChain tools for the voice agent.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { DynamicStructuredTool } from "@langchain/core/tools";
import { config } from "./openrouter.js";

export type McpToolInfo = {
  name: string;
  description: string;
};

type Connection = {
  client: Client;
  transport: StreamableHTTPClientTransport;
  tools: DynamicStructuredTool[];
  toolInfos: McpToolInfo[];
};

let conn: Connection | null = null;
let connecting: Promise<Connection> | null = null;

async function fetchJwt(): Promise<string> {
  if (config.MCP_TOKEN) return config.MCP_TOKEN;
  if (!config.MCP_USERNAME || !config.MCP_PASSWORD) {
    throw new Error(
      "Lab 9 MCP credentials missing. Set MCP_TOKEN or MCP_USERNAME + MCP_PASSWORD in server/.env.",
    );
  }
  const res = await fetch(config.MCP_AUTH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: config.MCP_USERNAME, password: config.MCP_PASSWORD }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`MCP auth failed (HTTP ${res.status}): ${body || res.statusText}`);
  }
  const data = (await res.json()) as { token?: string };
  if (!data.token) throw new Error("MCP auth response did not include a token.");
  return data.token;
}

function formatToolResult(result: Record<string, unknown>): string {
  const parts = Array.isArray(result.content) ? result.content : [];
  const text = parts
    .map((p) => {
      if (p && typeof p === "object" && "text" in p && typeof (p as { text?: unknown }).text === "string") {
        return (p as { text: string }).text;
      }
      return JSON.stringify(p);
    })
    .join("\n")
    .trim();
  return text || JSON.stringify(result);
}

export async function resetMcpConnection() {
  const prev = conn;
  conn = null;
  if (prev) {
    await prev.client.close().catch(() => {});
  }
}

async function openConnection(): Promise<Connection> {
  const token = await fetchJwt();
  const transport = new StreamableHTTPClientTransport(new URL(config.MCP_URL), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });

  const client = new Client(
    { name: "lab19-voice-agent", version: "1.0.0" },
    { capabilities: {} },
  );

  await client.connect(transport);
  const listed = await client.listTools();
  const toolInfos: McpToolInfo[] = [];

  const tools = listed.tools.map((t) => {
    const description = t.description ?? t.title ?? `MCP tool ${t.name}`;
    toolInfos.push({ name: t.name, description });

    const schema = (t.inputSchema ?? { type: "object", properties: {} }) as Record<string, unknown>;

    return new DynamicStructuredTool({
      name: t.name,
      description,
      schema,
      func: async (args: Record<string, unknown>) => {
        try {
          const result = await client.callTool({ name: t.name, arguments: args ?? {} });
          return formatToolResult(result);
        } catch (err) {
          // Retry once with a fresh MCP session/token if the session expired or restarted
          console.warn(`[MCP] tool ${t.name} failed (${(err as Error).message}), reconnecting…`);
          await resetMcpConnection();
          const fresh = await ensureMcpConnection();
          const result = await fresh.client.callTool({ name: t.name, arguments: args ?? {} });
          return formatToolResult(result);
        }
      },
    });
  });

  console.log(`[MCP] Connected to ${config.MCP_URL} — tools: ${toolInfos.map((t) => t.name).join(", ") || "(none)"}`);
  return { client, transport, tools, toolInfos };
}

export async function ensureMcpConnection(): Promise<Connection> {
  if (conn) return conn;
  if (!connecting) {
    connecting = openConnection()
      .then((c) => {
        conn = c;
        return c;
      })
      .finally(() => {
        connecting = null;
      });
  }
  return connecting;
}

export async function getMcpTools(): Promise<DynamicStructuredTool[]> {
  const c = await ensureMcpConnection();
  return c.tools;
}

export async function getMcpStatus(): Promise<{
  connected: boolean;
  url: string;
  tools: McpToolInfo[];
  error?: string;
}> {
  try {
    const c = await ensureMcpConnection();
    return { connected: true, url: config.MCP_URL, tools: c.toolInfos };
  } catch (err) {
    return {
      connected: false,
      url: config.MCP_URL,
      tools: [],
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
