# Lab 01 · Bug report intake

Easy · 20 min (estimated build and test time)

Submit a critical checkout bug and watch it appear in both the developer queue and the alert output.

## Set up

Create a reports table with app, severity and description (all text). Prefix table and workflow names with your initials in a shared workspace.

## Build the workflow

1. Build a Form Trigger with required app and description fields and a severity dropdown containing low, normal and critical.
2. Insert the submission into reports before checking severity. Preserve the inserted row ID for the alert.
3. Use an IF node on severity. End the critical branch with an Edit Fields node producing alertText with the app, report ID and description. End the other branch with a receipt containing the report ID.

## Ask Claude to build the draft

Attach this guide or paste it above this prompt.

> Use the n8n MCP tools available to you to build Lab 01, Bug report intake, using the schema and rules in this guide. Keep the workflow unpublished. Label each branch with its business outcome. Identify any table, credential or node I need to configure manually. If workflow creation is unavailable, give me the node settings and expressions to enter. Walk me through the first test and ask me to predict the second outcome before running it.

## Test data

Form submissions, in order.

```text
Shop | low | Logo is misaligned
Shop | critical | Checkout returns 500
```

## Acceptance tests

- [ ] First submission: one report and a receipt. Second submission: a second report and an alert containing Checkout returns 500.
- [ ] Leave description empty. The form should require it before a report can be created.

## Stretch exercise

Add an owner field derived from app and show it in the critical alert.

[Back to workshop overview](readme.md)
