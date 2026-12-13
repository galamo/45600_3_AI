# Lab 02 · GitHub release radar

Easy · 25 min (estimated build and test time)

Check a public repository for a release and emit a digest item only when its release ID changes.

## Set up

Create release_state with repo and lastReleaseId (text). Insert one row with repo n8n-io/n8n and lastReleaseId set to unseen. Prefix table and workflow names with your initials in a shared workspace.

## Build the workflow

1. Connect a Manual Trigger to HTTP Request. GET https://api.github.com/repos/n8n-io/n8n/releases/latest with a User-Agent header of n8n-classroom. Extract id as text, tag_name and html_url.
2. Read the state row for that repo. Compare lastReleaseId with the fetched ID. Reference the HTTP node explicitly if reading the row replaced the input item.
3. On change, produce a digest item containing tag and link, then update that same state row. On an equal ID, end the run. Add a Schedule Trigger for a daily check once manual runs pass.

## Ask Claude to build the draft

Attach this guide or paste it above this prompt.

> Use the n8n MCP tools available to you to build Lab 02, GitHub release radar, using the schema and rules in this guide. Keep the workflow unpublished. Label each branch with its business outcome. Identify any table, credential or node I need to configure manually. If workflow creation is unavailable, give me the node settings and expressions to enter. Walk me through the first test and ask me to predict the second outcome before running it.

## Test data

Offline alternative for a rate-limited classroom: pin this response on the HTTP node.

```json
{
  "id": 101,
  "tag_name": "v1.2.0",
  "html_url": "https://example.org/releases/v1.2.0"
}
```

## Acceptance tests

- [ ] First run produces one digest item and changes the existing row. Repeat with the same response and verify the digest branch has zero items.
- [ ] Change the pinned ID to 102 and the tag to v1.3.0. Exactly one new digest item should appear on the next run.

## Stretch exercise

Track a second repository using a separate state row.

[Back to workshop overview](readme.md)
