# Authentication options for the `expenses_report` form

Workflow: `expenses_report` (n8n Cloud, `galamo.app.n8n.cloud`, folder **Lectures**).
Form path: `/form/expenses-receipt`.

By default an n8n Form Trigger is public: anyone with the URL can upload a receipt, which writes to the Google Sheet and spends AI credits. Below are the ways to restrict it, from simplest to most flexible.

**Currently implemented:** Option 2 – n8n User Auth.

---

## Option 1 – Basic Auth (built-in, one shared login)

**Where:** Receipt Upload Form → `Authentication` = `Basic Auth`, then select or create an `HTTP Basic Auth` credential (username + password).

**How it works:** The browser shows a username/password prompt before the form loads. Everyone uses the same credentials.

| Pros | Cons |
|------|------|
| Setup in one minute, no extra nodes | One shared password for everyone |
| Blocks the form before any workflow runs | Can't tell users apart or revoke one person |
| | To revoke access you must change the password for everyone |

**Good for:** a small trusted group, quick demos.

---

## Option 2 – n8n User Auth (built-in, n8n accounts) ✅ implemented

**Where:** Receipt Upload Form → `Authentication` = `n8n User Auth`.

Settings used:

- `Trusted Source` = `n8n-internal`
- `Require Execute Access` = `false` (any account on the instance can upload; set `true` to allow only users with execute permission on this workflow's project)
- `Options → Include User in Output` = `true` (the submitter's id, email and name appear in the trigger output)

**How it works:** Users who aren't signed in to the n8n instance are redirected to the n8n login page, then back to the form.

**Managing users:** add someone from **Settings → Users → Invite**. Remove the account to take access away.

| Pros | Cons |
|------|------|
| Real per-person accounts, revocable | Every uploader needs an n8n seat (plan limits) |
| Blocks before any workflow runs | Uploaders get an account in the automation tool itself |
| Knows who uploaded (email in output) | |

**Possible extension:** add an `הועלה ע״י` column to both sheet tabs, filled from the logged-in user's email.

---

## Option 3 – Users table + username/password fields (custom)

**Where:** inside the workflow, using an n8n **Data Table**.

Table `expense_users`: `username`, `password_hash`, `active` (boolean), `display_name`.

```mermaid
flowchart TD
  form["Form Trigger (username, password, receipt)"] --> hash["Crypto: SHA-256(salt + password)"]
  hash --> lookup["Data Table: get row by username"]
  lookup --> check{"row exists AND active AND hash matches"}
  check -->|yes| agent["AI Agent → Normalize → Sheets"]
  check -->|no| denied["Form Ending: שם משתמש או סיסמה שגויים"]
```

**Notes:**

- Store only hashes, never plain passwords. Use a fixed secret salt.
- The check runs **before** the AI Agent, so rejected uploads cost no model credits.
- Disable a user by setting `active = false`.
- No session: the user types credentials on every upload.
- No built-in lockout. Add a `failed_attempts` counter if needed.

| Pros | Cons |
|------|------|
| Users don't need n8n accounts | More nodes to build and maintain |
| Full control (active flag, display name, roles) | The form page itself stays public, rejection happens after submit |
| Can log the uploader to the sheet | You manage password hashing yourself |

---

## Option 4 – Personal link per user (token in URL)

**Where:** a `Hidden Field` named `token` on the form, plus the same Data Table lookup as Option 3.

Each user gets a unique link: `https://galamo.app.n8n.cloud/form/expenses-receipt?token=<their-token>`.
The workflow looks up the token in `expense_users`, and continues only if it exists and is active.

| Pros | Cons |
|------|------|
| No typing, best user experience | Anyone holding the link can upload |
| Revoke by deactivating the token | Links can leak (forwarded, browser history) |

---

## Option 5 – Workflow-level hardening (combine with any option above)

- **IP allowlist:** Receipt Upload Form → `Options → IP(s) Allowlist`, for example an office network.
- **Ignore bots:** `Options → Ignore Bots` = `true`, so link previewers don't trigger runs.
- **Error workflow:** `Workflow Settings → Error Workflow` sends an alert when a run fails.
- **Webhook + JWT (advanced):** replace the form with a custom HTML page that logs in and sends a JWT to a Webhook node with `JWT Auth`. Only worth it if you already have a front end.

---

## Comparison

| Option | Per-user identity | Needs n8n seat | Extra nodes | Blocks before run |
|--------|------------------|----------------|-------------|-------------------|
| 1. Basic Auth | ❌ | ❌ | 0 | ✅ |
| 2. n8n User Auth ✅ | ✅ | ✅ | 0 | ✅ |
| 3. Users table + password | ✅ | ❌ | 3–4 | ❌ (rejects after submit) |
| 4. Token link | ✅ | ❌ | 3 | ❌ (rejects after submit) |
| 5. IP allowlist | ❌ | ❌ | 0 | ✅ |
