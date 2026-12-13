# Exercise 2 · Route receipts for human review

**Challenge · 35–45 minutes.** Finance wants to see receipts of ILS 500 or more and receipts with missing information. Build an n8n workflow that creates one review case per receipt, even if an employee resubmits it. Start with the fixture below or connect the extracted fields from Exercise 1. This lab runs independently of Excel.

## Build

1. Create an n8n Data Table named `receipt_review` with text columns `receiptId`, `merchant`, `reason` and `status`. Use a stable receipt ID supplied by the submitting system.
2. Connect Manual Trigger to a Code node in **Run Once for All Items** mode. Paste the fixture below. Each object becomes a separate n8n item.
3. Add an Edit Fields or Code node that assigns one reason per item. Apply these rules in order: missing merchant/date/total → `missing_fields`; currency other than ILS → `currency_review`; total ≥ 500 → `high_value`; otherwise → `accepted`. Treat a numeric zero as present.
4. Use an IF or Switch node to direct accepted items to an output showing the receipt ID and result. On the other branch, use the Data Table node to **If Row Does Not Exist**, matching `receiptId`, then insert the item with status `pending`. Process the fixture runs sequentially for this exercise.
5. Open the table as the reviewer and change one pending case to `approved`. Run the same input again. Explain how your workflow preserves the reviewer's decision.

```javascript
const receipts = [
  ["R1", "Cedar Books", "2026-11-30", 499.99, "ILS"],
  ["R2", "Oak Café", "2026-11-30", 500, "ILS"],
  ["R3", "Pine Market", null, 620, "ILS"],
  ["R4", "City Taxi", "2026-12-01", 12, "USD"],
  ["R5", "Gift Counter", "2026-12-01", 0, "ILS"]
];
return receipts.map(([receiptId, merchant, purchaseDate, total, currency]) =>
  ({ json: { receiptId, merchant, purchaseDate, total, currency } }));
```

## Check your work

| Receipt | Expected first-run result |
| --- | --- |
| R1 and R5 | Both accepted |
| R2 | Pending, high_value |
| R3 | Pending, missing_fields |
| R4 | Pending, currency_review |

**Submit:** your workflow export and a table screenshot after approving R2 and replaying all five records. The table should contain three cases and R2 should still be approved.

**Stretch:** Add a second form for a reviewer to enter an ID and a decision. Update only an existing pending case. Return a clear result for an unknown ID.

**Claude MCP prompt:** “Create the five-item fixture and routing nodes. Leave the Data Table selection to me. Ask me to predict the output for the threshold case before showing it.”
