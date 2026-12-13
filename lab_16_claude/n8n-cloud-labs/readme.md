# n8n Cloud workshop with Claude and MCP

Build eight independent automations. Claude helps draft the nodes through the Model Context Protocol (MCP). Your job is to specify the rules, inspect the data moving between nodes, and prove that every branch works.

## Choose a lab

| Lab | Level and time | What you will demonstrate |
| --- | --- | --- |
| [1. Bug report intake](01-bug-report.md) | Easy · 20 min | Submit a critical checkout bug and watch it appear in both the developer queue and the alert output. |
| [2. GitHub release radar](02-release-radar.md) | Easy · 25 min | Check a public repository for a release and emit a digest item only when its release ID changes. |
| [3. Purchase request approval](03-purchase-approval.md) | Easy–medium · 25 min | Route a purchase request to the right queue and make the ₪1,000 boundary visible. |
| [4. Order webhook with replay handling](04-order-webhook.md) | Medium · 35 min | Give a store a JSON endpoint it can safely retry after a lost response in a sequential test. |
| [5. CI failure digest](05-ci-digest.md) | Medium · 40 min | Turn repeated CI failures into one daily report that shows which tests broke most often. |
| [6. Orders and payments reconciliation](06-reconciliation.md) | Medium · 35 min | Find what finance needs to investigate when payments and orders disagree. |
| [7. AI support-ticket router](07-ticket-router.md) | Medium · 35 min | Use a model to classify free text, then make routing decisions from validated fields. |
| [8. Workshop registration and waitlist](08-waitlist.md) | Medium–hard · 45 min | Fill a two-seat workshop, cancel a seat and promote the earliest waiting attendee. |

For a 90-minute lesson, spend 10 minutes checking access, 20 on bug intake, 35 on a paired lab, 15 on exchanging test cases, and 10 reviewing executions. Choose the webhook for developers, reconciliation for operations, or ticket routing for a mixed group. The other guides work as follow-up assignments.

## Before class

- Give each pair access to an n8n Cloud project and Claude with the intended MCP connection. Ask Claude to list its available workflow operations. Try creating a disposable draft if creation is offered. If the connection supports fewer operations, follow the numbered build steps in the editor.
- Assign a short team prefix for table names, workflows and webhook paths. Each team should own its test data. Where a lab asks for a table, create an n8n Data Table and select it in the relevant nodes.
- Only the live version of Lab 7 needs model credentials. Its mock path covers routing without a model call. Lab 2 includes an offline GitHub response. All alert and digest outputs can be inspected inside the editor.

## Run and inspect a test

1. Open one guide and set up its tables or fixtures. Paste the guide and its Claude prompt into the same conversation. Review the resulting draft in n8n and select any required tables or credentials.
2. For a form, start a test execution and open the test form. For a webhook, start listening for a test event, copy the displayed test URL, then POST the fixture below or the one from your guide. Re-arm the test listener before the next request when needed. For scheduled flows, use the manual trigger during class.
3. Click the trigger output and inspect one item. A webhook usually wraps submitted fields under `body`. Check the next node’s input before writing expressions. In particular, an empty table lookup may emit zero items and stop downstream processing.
4. Run all acceptance tests. Inspect the branch taken, the response or final node output, and the resulting table rows. Save one successful case and one edge case in your lab notes. Use fresh IDs or reset only your team’s fixture rows when repeating a test sequence.

### Example webhook request for Lab 4

Replace the placeholder with the test URL copied from your workflow. The `-i` flag shows the HTTP status alongside the JSON response.

```bash
curl -i -X POST 'PASTE_YOUR_TEST_URL_HERE' \\
  -H 'Content-Type: application/json' \\
  -d '{"eventId":"evt-101","orderId":"ord-9","amount":0}'
```

## Pair review

Give a partner the workflow and one fresh input. Ask them to predict the result, run it, and trace the first node where the observed result diverges. For a webhook, record the HTTP status as well as the response body. For a stateful workflow, record the row count before and after the run.
