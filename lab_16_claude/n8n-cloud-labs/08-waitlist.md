# Lab 08 · Workshop registration and waitlist

Medium–hard · 45 min (estimated build and test time)

Fill a two-seat workshop, cancel a seat and promote the earliest waiting attendee.

## Set up

Create registrations with email, status and joinedAt (text). Use the table row ID as a tie-breaker. Start with an empty table and capacity 2. Prefix table and workflow names with your initials in a shared workspace.

## Build the workflow

1. Build a form with email and action (register or cancel). Trim and lowercase email before any lookup. Process submissions sequentially in the base lab.
2. On register, check for an active row (confirmed or waiting) with that email. If found, return its existing status. Otherwise count confirmed rows and insert confirmed when count is below two, or waiting when full. Record joinedAt in UTC.
3. On cancel, find the active row. If absent, return a no-change receipt. Mark a found row cancelled. Only when a confirmed seat was freed, select the earliest waiting row by joinedAt, then row ID, and update it to confirmed.
4. Return the affected attendee and any promoted attendee. Ensure empty lookups continue so the first registration and a cancellation with no waiters can complete.

## Ask Claude to build the draft

Attach this guide or paste it above this prompt.

> Use the n8n MCP tools available to you to build Lab 08, Workshop registration and waitlist, using the schema and rules in this guide. Keep the workflow unpublished. Label each branch with its business outcome. Identify any table, credential or node I need to configure manually. If workflow creation is unavailable, give me the node settings and expressions to enter. Walk me through the first test and ask me to predict the second outcome before running it.

## Test data

Submit sequentially using test email addresses.

```text
register a@example.org
register b@example.org
register c@example.org
register d@example.org
cancel a@example.org
register B@example.org
```

## Acceptance tests

- [ ] After four registrations A and B are confirmed, C and D are waiting. Cancelling A promotes C while D stays waiting.
- [ ] Submitting uppercase B leaves B’s single active row unchanged. Cancel D and confirm no other status changes. Cancel A again and verify no further promotion.

## Stretch exercise

Submit two registrations simultaneously for the last seat. Design a transaction around the capacity check and promotion to preserve the capacity limit.

[Back to workshop overview](readme.md)
