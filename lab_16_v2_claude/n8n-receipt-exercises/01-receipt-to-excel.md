# Exercise 1 · Turn an uploaded receipt into an illustrated Excel entry

**Challenge · 60–90 minutes.** An employee uploads a receipt on December 1 for a purchase made on November 30. Finance should find the purchase in the November worksheet, with the original receipt image directly below its details. Build this workflow in n8n Cloud.

## Before class

Use a synthetic PNG or JPEG receipt under 1 MB. Create a blank workbook named `Expenses.xlsx` in OneDrive for Business. You need n8n Cloud, an image-capable model credential, and a Microsoft 365 business environment with Office Scripts and a Power Automate HTTP request trigger available. For a shared class, give each student a separate workbook. An instructor can prepare the Excel writer below in advance.

## Build the workflow

1. **Receive the image.** Add an n8n Form Trigger with one required File field named `receipt`. Allow one PNG or JPEG. Open the test form, submit a picture and inspect the Binary tab. Confirm the actual binary property name before mapping the image.
2. **Keep two copies of the input in the workflow.** Branch after the trigger. On one branch, use an image-analysis node such as OpenAI → Image → Analyze Image and select the uploaded binary field. On the other, use Extract From File → Move File to Base64 String and name its output `imageBase64`. Merge the two single-item results by position. This preserves the original picture even if the model returns only text.
3. **Extract the purchase details.** Ask the model: “Read this receipt. Return a JSON object with merchant, purchaseDate (YYYY-MM-DD), total (number) and currency (three-letter code). Use the final amount paid, including tax. Use null for missing or ambiguous values.” Inspect the output and parse the returned JSON string if needed.
4. **Choose the worksheet.** Use an IF node to require a merchant, a real unambiguous calendar date, a numeric total and a currency. Send incomplete items to a review output containing the filename and reason. For valid items derive `month` from the first seven characters of the validated purchase date. Keep the date as a string to avoid a timezone shift.
5. **Write to Excel.** Use HTTP Request to POST the four validated fields, `month` and `imageBase64` as JSON to the Excel writer. Match its configured authentication. Treat the write as successful only after the writer returns its worksheet name and row number.

## Excel writer

In Power Automate, create a flow with **When an HTTP request is received**, then **Excel Online (Business) → Run script**, then **Response**. Configure the trigger for one concurrent run so two uploads cannot claim the same row. Bind the request fields to the script parameters and return the script result after success. Example request body for defining the trigger schema (replace the placeholder with actual Base64 at runtime):

```json
{"merchant":"Cedar Books","purchaseDate":"2026-11-30","total":47.20,"currency":"ILS","month":"2026-11","imageBase64":"BASE64_IMAGE_BYTES"}
```

In Excel on the web, open **Automate → New Script**. Use this starter writer. Each receipt takes two rows. The second row has a fixed height, so the next receipt starts below the picture.

```typescript
function main(workbook: ExcelScript.Workbook, merchant: string, purchaseDate: string,
  total: number, currency: string, month: string, imageBase64: string) {
  const sheet = workbook.getWorksheet(month) ?? workbook.addWorksheet(month);
  if (!sheet.getUsedRange(true)) {
    sheet.getRange("A1:D1").setValues([["Purchase date", "Merchant", "Total", "Currency"]]);
  }
  const used = sheet.getUsedRange(true);
  const row = used.getRowIndex() + used.getRowCount();
  const preview = sheet.getCell(row + 1, 0);
  preview.setValue("Receipt");
  preview.getFormat().setRowHeight(155);
  const picture = sheet.addImage(imageBase64);
  const scale = Math.min(1, 145 / picture.getHeight(), 280 / picture.getWidth());
  const width = picture.getWidth() * scale;
  const height = picture.getHeight() * scale;
  picture.setLockAspectRatio(false);
  picture.setWidth(width);
  picture.setHeight(height);
  picture.setLeft(preview.getLeft() + 4);
  picture.setTop(preview.getTop() + 4);
  const details = sheet.getRangeByIndexes(row, 0, 1, 4);
  details.setValues([[purchaseDate, merchant, total, currency]]);
  sheet.getCell(row, 2).setNumberFormat("0.00");
  return { worksheet: month, rowNumber: row + 1 };
}
```

## Prove it works

Create three mock receipts by typing the details into a document and taking a screenshot. Include both a subtotal and a final total on the first receipt.

| Upload, in order | Expected workbook result |
| --- | --- |
| Cedar Books · November 30, 2026 · subtotal 40.00 · total ILS 47.20 | Sheet `2026-11`, details in row 2, image in row 3 |
| Oak Café · December 1, 2026 · total ILS 18.00 | New sheet `2026-12`, details in row 2, image in row 3 |
| Pine Market · November 29, 2026 · total ILS 22.50 | Existing November sheet, details in row 4, image in row 5 |
| Repeat with the purchase date cropped out | Review output explains the missing date. Neither sheet gains a row. |

**Submit:** the exported n8n workflow, a screenshot of the two November entries and their pictures, and the review output. Remove credentials and private trigger URLs before sharing.

**Claude MCP prompt:** “Draft the n8n workflow through the validation and merge steps. Leave credentials and the Excel endpoint for me to configure. Show how the original binary reaches both branches.”

[Microsoft worksheet image API](https://learn.microsoft.com/en-us/javascript/api/office-scripts/excelscript/excelscript.worksheet) · [Run Office Scripts from Power Automate](https://learn.microsoft.com/en-us/office/dev/scripts/develop/power-automate-integration)
