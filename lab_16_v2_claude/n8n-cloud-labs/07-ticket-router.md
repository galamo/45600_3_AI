# Lab 07 · AI support-ticket router

Medium · 35 min (estimated build and test time)

Use a model to classify free text, then make routing decisions from validated fields.

## Set up

For live inference, select an instructor-provided model credential in n8n. For a credential-free run use the mock outputs below. Create tickets with message, queue and priority (text). Prefix table and workflow names with your initials in a shared workspace.

## Build the workflow

1. Collect a required message with Form Trigger. Preserve its original text.
2. Ask the model to return a JSON object with category (billing, technical or review) and priority (normal or high). Instruct it to choose review for insufficient detail. For offline testing, substitute an Edit Fields node with a sample model response.
3. Parse and validate both values. Route malformed output, unavailable model and unknown labels to review with normal priority. Connect the model error output to this fallback as well.
4. Use Switch to assign the queue and insert the original message, final queue and priority once. Inspect the stored result.

## Ask Claude to build the draft

Attach this guide or paste it above this prompt.

> Use the n8n MCP tools available to you to build Lab 07, AI support-ticket router, using the schema and rules in this guide. Keep the workflow unpublished. Label each branch with its business outcome. Identify any table, credential or node I need to configure manually. If workflow creation is unavailable, give me the node settings and expressions to enter. Walk me through the first test and ask me to predict the second outcome before running it.

## Test data

Test messages and mock responses.

```text
Charged twice for order 22 → {"category":"billing","priority":"normal"}
App crashes on login → {"category":"technical","priority":"high"}
Please call me → {"category":"review","priority":"normal"}
```

## Acceptance tests

- [ ] With mock responses, verify the three queue assignments exactly. Replace the response with broken JSON and then an unknown category. Both must reach review with the original message intact.
- [ ] With live inference, send the same messages. Record deviations and improve the classifier prompt. Force a model error in the mock path to exercise fallback.

## Stretch exercise

Add five labeled tickets, run them twice, and count how often the expected queue is selected.

[Back to workshop overview](readme.md)
