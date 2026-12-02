// START → router → (billing | shipping | clarify) → END
//
// The router writes `route`; a conditional edge sends the turn to the matching createAgent graph.
// The agents are added as nodes directly. The PostgresSaver checkpointer keeps each user's
// chat (thread_id = user id) and is what lets issue_refund pause and resume.
import { Annotation, END, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { billingAgent } from "./agents/billing.agent.js";
import { clarifyAgent } from "./agents/clarify.agent.js";
import { shippingAgent } from "./agents/shipping.agent.js";
import { connectionString } from "./db.js";
import { routeMessages, type Route } from "./router.js";

const SupportState = Annotation.Root({
  ...MessagesAnnotation.spec,
  route: Annotation<Route>(),
});

export const checkpointer = PostgresSaver.fromConnString(connectionString);

export const graph = new StateGraph(SupportState)
  .addNode("router", async (state) => ({ route: await routeMessages(state.messages) }))
  .addNode("billing", billingAgent.graph)
  .addNode("shipping", shippingAgent.graph)
  .addNode("clarify", clarifyAgent.graph)
  
  .addEdge(START, "router")
  .addConditionalEdges("router", (state) => (state.route === "unclear" ? "clarify" : state.route), [
    "billing",
    "shipping",
    "clarify",
  ])
  .addEdge("billing", END)
  .addEdge("shipping", END)
  .addEdge("clarify", END)
  .compile({ checkpointer });
