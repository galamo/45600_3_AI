# Lab 05 · CI failure digest

Medium · 40 min (estimated build and test time)

Turn repeated CI failures into one daily report that shows which tests broke most often.

## Set up

Create ci_events with repo, branch, commitSha, testName, result and receivedAt (text). Store receivedAt as a UTC ISO timestamp. Prefix table and workflow names with your initials in a shared workspace.

## Build the workflow

1. Workflow A: accept POSTed JSON from the fixture below. Validate the required fields, add the current UTC timestamp and insert one row per event. Respond with a JSON receipt.
2. Workflow B: connect Manual Trigger and Schedule Trigger to the same read step. For class, read today’s UTC rows. For the daily schedule, select the previous complete UTC day and configure the schedule in UTC.
3. Keep failed rows. In a Code node set to run once for all items, group by repo, branch and testName across commits. Count rows, sort by count descending, and produce one digest with a line per group. Handle zero failures with a single clear-status output.

## Ask Claude to build the draft

Attach this guide or paste it above this prompt.

> Use the n8n MCP tools available to you to build Lab 05, CI failure digest, using the schema and rules in this guide. Keep the workflow unpublished. Label each branch with its business outcome. Identify any table, credential or node I need to configure manually. If workflow creation is unavailable, give me the node settings and expressions to enter. Walk me through the first test and ask me to predict the second outcome before running it.

## Test data

POST this event three times with commitSha a1, a2 and a3, then once with testName set to login.

```json
{
  "repo": "shop",
  "branch": "main",
  "commitSha": "a1",
  "testName": "checkout",
  "result": "failed"
}
```

## Acceptance tests

- [ ] Add a fifth event with result passed. Run the manual digest: checkout = 3 and login = 1, in that order. The passed event contributes zero.
- [ ] Change the reporting date to an empty day. Inspect the output for a clear-status digest. Enable an empty-result path on the read node if execution stops early.

## Stretch exercise

Add a failure on a feature branch. Show that it creates a separate group.

[Back to workshop overview](readme.md)
