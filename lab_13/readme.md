# Lab 13: Support agents (LangGraph + TypeScript)

A customer support chat. A cheap **Gemini router** classifies each message as `billing`, `shipping` or `unclear`.
A conditional edge sends it to a **GPT 5.6 `createAgent`** (billing or shipping) or to a clarifying agent.
Refunds **pause for human approval**. Postgres holds the data, and the UI tabs update live while the agents work.

```mermaid
flowchart TD
  startNode([START]) --> routerNode["router (Gemini, structured output)"]
  routerNode -->|billing| billingAgent["billing agent (createAgent)"]
  routerNode -->|shipping| shippingAgent["shipping agent (createAgent)"]
  routerNode -->|unclear| clarifyAgent["clarify agent (asks a question)"]
  billingAgent -->|"issue_refund pauses"| approvalCard["UI Approve or Reject"]
  approvalCard -->|resume| billingAgent
  billingAgent --> endNode([END])
  shippingAgent --> endNode
  clarifyAgent --> endNode
```

## Run it

Needs Node 20+ and Docker.

```bash
npm run setup      # installs everything, creates .env, starts Postgres, seeds it
# set OPENROUTER_API_KEY and JWT_SECRET in .env
npm run dev        # Postgres + API (:3013) + UI (http://localhost:5186)
```

| Script | What it does |
| --- | --- |
| `npm run db:schema` | Runs `db/01-schema.sql`, one statement at a time. |
| `npm run db:seed` | Runs `db/02-seed.sql`: truncates and re-inserts the dummy data, and clears all chats. |
| `npm run db:sql` | Runs the schema, then the seed. |
| `npm run db:reset` | Drops the volume and recreates the database from `db/*.sql`. |
| `npm run typecheck` | Type-checks the server and the client. |

Models are set in `.env`: `ROUTER_MODEL` (default `google/gemini-2.5-flash-lite`) and `AGENT_MODEL` (default `openai/gpt-5.6-luna`).

## Demo logins (password `demo123`)

| User | Why it's interesting |
| --- | --- |
| `omer@demo.com` | No refund account, so the agent asks for bank details first |
| `dana@demo.com` | Has a refund account and an order in transit |
| `maya@demo.com` | Has a pending payment and an already-refunded one |

## Demo script

1. **"Something's wrong"**: the router returns `unclear`, and the clarify agent asks whether it's about a payment or a delivery.
2. **"Where is my order?"**: routed to shipping, which calls `get_my_orders` and then `get_tracking`.
3. **"Refund my last payment"** (as Omer): routed to billing.
   - `get_refund_account` returns `none`, so the agent asks for the details. Reply with something like *"Omer Cohen, Demo Bank, TEST-0000-1234"*.
   - The agent calls `save_refund_account`. The Billing tab gets a dot.
   - The agent calls `issue_refund`, and the graph **pauses**. An Approve/Reject card appears.
   - Approve: a `refunds` row is inserted and the payment becomes `refunded`. Both rows flash on the Billing tab.
   - Reject: nothing changes, and the agent tells the user.

Open the small trace under any reply to see the chain: router, then the agent's model and tool calls, each with timing.
The server console prints the same lines:

```
15:06:18.398 router      model google/gemini-2.5-flash-lite           -> billing          930ms
15:06:20.484 billing     model openai/gpt-5.6-luna                    -> tool_calls: save_refund_account 2.1s
15:06:20.516 billing     tool save_refund_account {"holderN…          -> Refund account saved. 30ms
15:06:24.348 billing     model openai/gpt-5.6-luna                    -> tool_calls: issue_refund 3.8s
15:06:24.428 billing     pause tool issue_refund                      -> PAUSED (waiting for approval)
15:06:24.430 request     chat total                                   -> 7.0s
```

## How it's built

```
server/src/
  server.ts               Express: login (JWT), chat, resume, history, data endpoints
  graph.ts                StateGraph: router → conditional edge → agent nodes, PostgresSaver checkpointer
  router.ts               Gemini withStructuredOutput({ route })
  chat.ts                 runs a turn; reads the reply and a pending refund interrupt
  agents/*.agent.ts       one createAgent per agent, with its prompt
  tools/*.tools.ts        DB tools; userId comes from config.configurable, never from the model
  middleware/logging.ts   createMiddleware: wrapModelCall / wrapToolCall / agent node timing
  log.ts                  console format + per-request trace (AsyncLocalStorage)
db/01-schema.sql, 02-seed.sql   mounted into the Postgres container
client/                   Vite + React + axios: Chat, Products, Orders & Shipping, Billing & Refunds
```

- **Per-user memory.** `thread_id` is the user id. The checkpointer stores the chat, so a reload restores it from `graph.getState`. "New chat" deletes the thread.
- **Human in the loop.** `humanInTheLoopMiddleware({ interruptOn: { issue_refund } })` interrupts inside the billing subgraph. `POST /api/chat/resume` sends `new Command({ resume: { decisions: [{ type: "approve" | "reject" }] } })`.
- **Data isolation.** Every tool reads `userId` from the run config, which the server sets from the JWT. The model never chooses whose data to read.
- **Passwords** are hashed with pgcrypto `crypt()` and checked in SQL.
