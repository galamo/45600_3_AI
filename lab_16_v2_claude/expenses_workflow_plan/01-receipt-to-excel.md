---
name: expenses report workflow
overview: "Build an unpublished n8n Cloud workflow named expenses_report: a form upload of one PNG or JPEG receipt, an AI Agent that extracts seller, amount, date, and a Hebrew category, then appends a row to the December expenses tab or the errors tab in the same Google spreadsheet."
todos:
  - id: create-workflow
    content: Create unpublished n8n workflow expenses_report (MCP, or importable JSON if MCP stays down)
    status: pending
  - id: form-and-agent
    content: Add PNG/JPEG form trigger, vision AI Agent, and structured extractor for name, amount, date, Hebrew category
    status: pending
  - id: route-sheets
    content: Normalize defaults and append to expenses gid 0 or errors gid 1942696357 based on a valid amount
    status: pending
  - id: form-ending
    content: Return a Hebrew completion page for the saved row and for the error-file row
    status: pending
isProject: false
---

# expenses_report workflow

Create an unpublished workflow named `expenses_report` on n8n Cloud (`galamo.app.n8n.cloud`, MCP in [lab_16_v2_claude/.mcp.json](lab_16_v2_claude/.mcp.json)). Leave the Google Sheets OAuth credential and the vision chat-model credential for you to select in the editor. The n8n MCP connection is currently failing discovery; implementation will retry it, and if creation is still unavailable the same node settings will be written as an importable workflow JSON under [lab_16_v2_claude/expenses_workflow_plan](lab_16_v2_claude/expenses_workflow_plan).

Both Drive links are tabs of spreadsheet `1fp6PT7GTz9x4Eqwt-6YjfcFFj4LsLNgFS8ccMhcyREE`:

- Expenses tab, gid `0`, columns from [הוצאות - חודש דצמבר.csv](lab_16_v2_claude/expenses_workflow_plan/הוצאות%20-%20חודש%20דצמבר.csv): `שם`, `קטגוריה`, `סכום`, `תאריך`
- Errors tab, gid `1942696357`, columns from [הוצאות - שגיאות.csv](lab_16_v2_claude/expenses_workflow_plan/הוצאות%20-%20שגיאות.csv): `שם`, `תאריך`, `שגיאה`, `חסר`

Append under the existing header row. Target each tab by sheet id so the Hebrew tab name does not have to be guessed. Likely tab names, from the CSV filenames, are `חודש דצמבר` and `שגיאות`.

```mermaid
flowchart TD
  form[FormTrigger] --> agent[AIAgent]
  agent --> normalize[Normalize]
  normalize --> amountOk{amountValid}
  amountOk -->|yes| expenses[AppendExpenses]
  amountOk -->|no| errors[AppendErrors]
  expenses --> saved[FormSaved]
  errors --> failed[FormErrorFile]
```

## 1. Form trigger

n8n Form Trigger, one required File field named `receipt`. Accept a single `.png`, `.jpg`, or `.jpeg`. Form title `העלאת קבלה`. Respond when the workflow finishes so the completion page can say which sheet was written.

## 2. AI Agent

AI Agent node with a vision chat model sub-node (OpenAI `gpt-4o`, or the image-capable credential already on the instance) and a Structured Output Parser. Attach the form binary property `receipt` as the image input. Confirm that property name from the trigger’s Binary tab on the first test run.

The agent returns only this object:

- `name`: trade name of the seller printed on the receipt (the business at the top, Hebrew when the receipt is Hebrew). Empty string when unreadable.
- `amount`: final amount paid, including VAT (`סה״כ` / `סכום לתשלום`). Ignore subtotal and change (`עודף`) when a grand total is present. `null` when the amount is missing, unreadable, or two totals cannot be resolved.
- `date`: purchase date as a calendar date, or `null` when the receipt has no clear date. The sheet never stores this raw value; the next node formats it.
- `category`: exactly one of `דלק`, `אוכל`, `ביגוד`, `שונות`.

## 3. Normalize, then route on amount only

A Code node applies the defaults. Routing uses the amount alone.

- **Amount valid:** a finite number greater than 0. A numeric string such as `"47.20"` is accepted. Then append to the expenses tab: `שם`, `קטגוריה`, `סכום`, `תאריך`.
- **Amount missing or not a positive number:** do not append to the expenses tab. Append to the errors tab: `שם`, `תאריך`, `שגיאה` = `הסכום לא חולץ מהקבלה`, `חסר` = `סכום`.
- **Date:** use the receipt date when it is a real calendar date. Otherwise use today in `Asia/Jerusalem`. Write `תאריך` on both tabs as `DD/MMM/YY` with an English month abbreviation, for example `30/Nov/26`. The Code node formats it with Luxon `dd/MMM/yy`, so the model cannot misspell the month.
- **Category:** keep the value only when it is one of the four Hebrew labels. Any other value becomes `שונות`.
- **Name:** trimmed seller name. When empty, write `לא זוהה`. A missing name still goes to the expenses tab when the amount is valid.

## 4. Form completion

Exclusive endings, in Hebrew:

- Expenses row written: `הקבלה נשמרה`
- Error row written: `הסכום לא זוהה. הפרטים נשמרו בקובץ השגיאות`

## Manual steps after the draft exists

Select the Google Sheets credential on both append nodes and the vision model credential on the agent. Activate the workflow only after a test upload.

## Checks

- Clear receipt (seller, total, date, food or fuel): one new expenses row, Hebrew category, no error row.
- Receipt with the date cropped off and a clear total: expenses row, `תאריך` equals today in `Asia/Jerusalem` as `DD/MMM/YY` (today is `13/Dec/26`), category still set.
- A receipt dated 30 November 2026 is stored as `30/Nov/26` on the expenses tab.
- Unrecognized seller type (for example a pharmacy): category `שונות`, row still on the expenses tab.
- Total scratched out or two conflicting totals: no new expenses row; one errors row with `חסר` = `סכום`.

<!-- Upload the file into Drive - Link in the file  -->
<!-- Upload => link to the file  -->
<!-- CSV another column link to reciept  -->
