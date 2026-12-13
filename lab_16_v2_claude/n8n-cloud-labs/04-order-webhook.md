# Lab 04 · Order webhook with replay handling

Medium · 35 min (estimated build and test time)

Give a store a JSON endpoint it can safely retry after a lost response in a sequential test.

## Set up

Create orders with eventId and orderId (text), and amount (number). Begin with an empty table. Prefix table and workflow names with your initials in a shared workspace.

## Build the workflow

1. Create a POST Webhook and configure it to respond through Respond to Webhook. Read fields from the incoming body.
2. Require nonblank string IDs and a finite JSON number greater than or equal to zero. On failure, respond with HTTP 400 and status invalid.
3. Query orders by eventId. Ensure the no-match case continues (a lookup returning zero items can end a branch). On a match return HTTP 200 and status duplicate.
4. On a miss insert the validated body, then return HTTP 201 and status created. Set the response body to a JSON object on each branch.

## Ask Claude to build the draft

Attach this guide or paste it above this prompt.

> Use the n8n MCP tools available to you to build Lab 04, Order webhook with replay handling, using the schema and rules in this guide. Keep the workflow unpublished. Label each branch with its business outcome. Identify any table, credential or node I need to configure manually. If workflow creation is unavailable, give me the node settings and expressions to enter. Walk me through the first test and ask me to predict the second outcome before running it.

## Test data

POST body.

```json
{
  "eventId": "evt-101",
  "orderId": "ord-9",
  "amount": 0
}
```

## Acceptance tests

- [ ] Send the body twice in sequence. Expect 201 then 200, with one row containing amount 0.
- [ ] Use a new eventId and remove orderId. Expect 400. Repeat with amount -1 and with amount as the string "0". All three should leave the table unchanged.

## Stretch exercise

Send two concurrent requests for a fresh eventId. A lookup followed by insert can race. For a concurrency-safe version, use a database unique constraint on eventId and route the result of an atomic insert-on-conflict operation.

[Back to workshop overview](readme.md)
