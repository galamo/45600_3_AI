---
name: n8n users JWT login
overview: Add a POST login webhook on the local n8n instance that looks up username and password in the existing users data table and returns an HS256 JWT, or a 401 when no row matches.
todos:
  - id: jwt-credential
    content: Create an HS256 JWT credential whose passphrase is the hardcoded string n8n_is_the_best
    status: pending
  - id: build-workflow
    content: "Create the inactive login workflow: POST webhook, users lookup with AND filters and Always Output Data, IF, JWT sign, 200 and 401 responses"
    status: pending
  - id: test-login
    content: Test galamo success, wrong password, and unknown user, then activate the workflow
    status: pending
isProject: false
---

# n8n users login JWT

Build this on the local n8n instance that already has the **users** data table (`id`, `username`, `password`, `createdAt`, `updatedAt`). The screenshot row `galamo` / `galamo` is the success fixture. Leave the table unchanged.

n8n’s Data Table and JWT nodes are enough. No Code node and no extra database.

## Flow

```mermaid
flowchart TD
  webhook[Webhook POST login]
  lookup[Data Table Get users]
  found{id present}
  sign[JWT Sign HS256]
  ok[Respond 200]
  fail[Respond 401]
  webhook --> lookup --> found
  found -->|yes| sign --> ok
  found -->|no| fail
```

## Nodes

1. **Webhook** (`POST`, path `login`, authentication None).
   - Respond: **Using 'Respond to Webhook' Node**.
   - Production URL after activation: `http://localhost:5678/webhook/login`.
   - Body the caller sends:

```json
{ "username": "galamo", "password": "galamo" }
```

2. **Data Table** — Resource **Row**, operation **Get**, table **users** (from the list, the table already in Personal).
   - Must match: **All conditions** (AND). The node default can be OR, which would accept a username match or a password match.
   - `username` Equals `{{ $('Webhook').item.json.body.username }}`
   - `password` Equals `{{ $('Webhook').item.json.body.password }}`
   - Return All off, Limit `1`.
   - Settings: **Always Output Data** on. A miss returns zero items and would end the run before any response; with this on, the next node gets one empty item `{}`.

3. **IF** — true when `{{ $json.id }}` is not empty.

4. **JWT** on the true branch — operation **Sign**.
   - The signing key is the hardcoded passphrase `n8n_is_the_best`. The JWT node cannot take a raw string in the node field, so that exact value goes in a JWT credential: Key Type **Passphrase**, algorithm **HS256**, Passphrase Secret `n8n_is_the_best`.
   - Claims: Subject `{{ $json.id }}`, a custom `username` claim `{{ $json.username }}`, Expires In **1 hour**.
   - Do not put `password` in the claims or the HTTP body.

5. **Respond to Webhook** (true branch) — Respond With **JSON**, code **200**:

```json
{ "token": "<signed jwt from the JWT node>" }
```

The JWT node’s output field name is confirmed when the node is placed, then mapped into `token`.

6. **Respond to Webhook** (false branch) — Respond With **JSON**, code **401**:

```json
{ "error": "Invalid username or password" }
```

Same body for an unknown user and a wrong password. A missing body also fails the lookup and returns 401.

## How it will be created

n8n MCP is currently disconnected, so the workflow is created on `localhost:5678` through the n8n API, left inactive, then tested with the test webhook before activation.

## Checks

- `galamo` / `galamo` returns 200 and a three-part JWT. Decoded payload has `sub` of that row’s id, `username` `galamo`, and a future `exp`. Signature verifies with the passphrase `n8n_is_the_best`.
- `galamo` / `wrong` and `nobody` / `nope` each return 401 and the error object, with no token.
- Response body does not include the password.
