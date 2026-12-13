# Lab 06 · Orders and payments reconciliation

Medium · 35 min (estimated build and test time)

Find what finance needs to investigate when payments and orders disagree.

## Set up

Create fixture data in two Edit Fields nodes as arrays, or seed two data tables. All amounts use integer cents. Prefix table and workflow names with your initials in a shared workspace.

## Build the workflow

1. Start with Manual Trigger and load both datasets from the fixture. Pass both arrays together into one Code node; a single Edit Fields node with two JSON fields also works.
2. Index payments by orderId, retaining every matching payment. Walk the orders once. For each order count matches and calculate the received total.
3. Assign status in this order: zero matches → missing, multiple matches → duplicate, one unequal amount → mismatch, otherwise → matched. Emit one item per order with orderId, expectedCents, receivedCents and status.
4. Filter on status other than matched to build the investigation queue. Keep the upstream output available for checking all four orders.

## Ask Claude to build the draft

Attach this guide or paste it above this prompt.

> Use the n8n MCP tools available to you to build Lab 06, Orders and payments reconciliation, using the schema and rules in this guide. Keep the workflow unpublished. Label each branch with its business outcome. Identify any table, credential or node I need to configure manually. If workflow creation is unavailable, give me the node settings and expressions to enter. Walk me through the first test and ask me to predict the second outcome before running it.

## Test data

Fixture.

```json
{
  "orders": [
    {
      "orderId": "A",
      "cents": 1000
    },
    {
      "orderId": "B",
      "cents": 2000
    },
    {
      "orderId": "C",
      "cents": 3000
    },
    {
      "orderId": "D",
      "cents": 4000
    }
  ],
  "payments": [
    {
      "orderId": "A",
      "cents": 1000
    },
    {
      "orderId": "C",
      "cents": 2500
    },
    {
      "orderId": "D",
      "cents": 4000
    },
    {
      "orderId": "D",
      "cents": 4000
    }
  ]
}
```

## Acceptance tests

- [ ] A is matched, B missing, C mismatch and D duplicate. The investigation queue contains B, C and D.
- [ ] Verify B received 0, C received 2500 and D received 8000 cents. Repair C’s payment to 3000 and rerun: the queue shrinks to two.

## Stretch exercise

Detect a payment for an unknown order without dropping the original four orders.

[Back to workshop overview](readme.md)
