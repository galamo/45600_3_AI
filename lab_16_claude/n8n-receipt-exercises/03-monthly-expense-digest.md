# Exercise 3 · Build a monthly expense digest

**Challenge · 40–50 minutes.** On the first morning of each month, finance needs a draft email summarizing the previous month's accepted purchases. Build the report in n8n Cloud and verify it with a fixed reporting date before enabling the schedule. No Excel workbook is required for the fixture run.

## Input

Place this JSON array in an Edit Fields node under an array field named `receipts`. Also add a string field named `reportRunDate` with the value `2027-01-01`.

```json
[
  {"id":"A","date":"2026-12-01","currency":"ILS","total":47.20,"status":"accepted"},
  {"id":"B","date":"2026-12-31","currency":"ILS","total":18.00,"status":"accepted"},
  {"id":"C","date":"2026-12-15","currency":"USD","total":12.50,"status":"accepted"},
  {"id":"D","date":"2026-12-15","currency":"ILS","total":80,"status":"pending"},
  {"id":"E","date":"2027-01-01","currency":"ILS","total":90,"status":"accepted"}
]
```

## Build

1. Start with Manual Trigger. Compute the report month from the run date using the expression `{{ DateTime.fromISO($json.reportRunDate).minus({ months: 1 }).toFormat('yyyy-MM') }}`. Preserve the receipts array.
2. In a Code node, filter the array by month and accepted status. Group the qualifying receipts by currency. For the two fixture currencies, sum integer minor units using `Math.round(total * 100)` and format each final subtotal to two decimals. Emit one report item even when no purchases qualify.
3. Build a subject such as `Expense digest | 2026-12` and a plain-text body with one line per currency, showing its count and subtotal. For an empty month, output “No accepted expenses for YYYY-MM.”
4. Use Gmail's draft creation operation with a class mailbox, or stop at Edit Fields and inspect the subject and body if a mailbox is unavailable.
5. Add a Schedule Trigger for day 1 of every month at 09:00. Set the workflow timezone to `Asia/Jerusalem`. On this path, populate the run date from `{{ $now.toISODate() }}` and supply the receipt source before reusing your report logic. Keep the fixed date on the manual test path. Publish when ready for scheduled runs.

## Check your work

| Run date | Expected result |
| --- | --- |
| 2027-01-01 | December 2026: ILS 65.20 across 2 receipts and USD 12.50 across 1 |
| 2027-02-01 | January 2027: ILS 90.00 across 1 receipt |
| 2027-03-01 | One empty-month draft for February 2027 |

**Submit:** the exported workflow and the January 1 draft. Identify the two excluded receipts and explain why each was excluded.

**Stretch:** Replace the fixture with the worksheet from Exercise 1. Read detail rows, skip preview rows, and define which entries count as accepted before aggregation.

**Claude MCP prompt:** “Draft the aggregation node and the monthly schedule. Keep the manual fixture path available so I can test the December-to-January boundary.”
