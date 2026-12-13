# Lab 03 · Purchase request approval

Easy–medium · 25 min (estimated build and test time)

Route a purchase request to the right queue and make the ₪1,000 boundary visible.

## Set up

Create purchases with requester, item and status (text), and amount (number). Use ILS throughout. Prefix table and workflow names with your initials in a shared workspace.

## Build the workflow

1. Build a form with required requester, item and numeric amount fields.
2. Reject a blank, zero or negative amount before saving. Compare the numeric amount against 1000 using less-than-or-equal.
3. Set status to approved for the lower branch and pending_review for the upper branch. Insert once per valid submission. Use a filtered view or table query on pending_review as the manager queue.

## Ask Claude to build the draft

Attach this guide or paste it above this prompt.

> Use the n8n MCP tools available to you to build Lab 03, Purchase request approval, using the schema and rules in this guide. Keep the workflow unpublished. Label each branch with its business outcome. Identify any table, credential or node I need to configure manually. If workflow creation is unavailable, give me the node settings and expressions to enter. Walk me through the first test and ask me to predict the second outcome before running it.

## Test data

Submit these amounts individually for requester Alex and item Monitor.

```text
999
1000
1001
-1
```

## Acceptance tests

- [ ] 999 and 1000 are approved. 1001 is pending_review and is the only row in the manager queue.
- [ ] The negative amount leaves the table at three rows.

## Stretch exercise

Add a manager decision form. Only a pending request can transition to approved or declined.

[Back to workshop overview](readme.md)
