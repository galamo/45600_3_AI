import { test } from 'node:test';
import assert from 'node:assert/strict';

const URL = process.env.LOGIN_URL ?? 'http://localhost:5678/webhook/login';

const login = (username, password) =>
  fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });

test('galamo / galamo returns 200 and a token', async () => {
  const res = await login('galamo', 'galamo');
  const body = await res.json();
  console.log('response:', res.status, body);

  assert.equal(res.status, 200);
  assert.equal(typeof body.token, 'string');
  assert.ok(body.token.length > 0, 'token is empty');
});

test('galamo / wrong returns 401', async () => {
  const res = await login('galamo', 'wrong');
  const body = await res.json();
  console.log('response:', res.status, body);
  assert.equal(res.status, 401);
  assert.deepEqual(body, { error: 'Invalid username or password' });
});

test('unknown user returns 401', async () => {
  const res = await login('nobody', 'nope');
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), { error: 'Invalid username or password' });
});
