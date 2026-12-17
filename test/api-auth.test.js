import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../netlify/functions/api.js';
import { normalizedPath } from '../netlify/functions/_shared/http.js';

test('API path normalization accepts public and Netlify rewrite paths', () => {
  assert.equal(normalizedPath({ path: '/api/admin/session' }), '/admin/session');
  assert.equal(normalizedPath({ path: '/.netlify/functions/api/public/schedule' }), '/public/schedule');
});

test('administrative list is denied without a server-side session', async () => {
  process.env.ADMIN_EMAIL = 'admin@example.invalid';
  process.env.ADMIN_PASSWORD_HASH = 'test-hash-not-used';
  process.env.APP_ORIGIN = 'https://nutri.example';
  process.env.SESSION_SECRET = 'test-secret-with-at-least-32-bytes-long';
  const response = await handler({
    httpMethod: 'GET',
    path: '/api/admin/appointments',
    headers: {},
  });
  assert.equal(response.statusCode, 401);
  assert.deepEqual(JSON.parse(response.body), { error: 'Autenticação necessária.' });
});

test('login rejects cross-origin attempts before database access', async () => {
  process.env.ADMIN_EMAIL = 'admin@example.invalid';
  process.env.ADMIN_PASSWORD_HASH = 'test-hash-not-used';
  process.env.APP_ORIGIN = 'https://nutri.example';
  process.env.SESSION_SECRET = 'test-secret-with-at-least-32-bytes-long';
  const response = await handler({
    httpMethod: 'POST',
    path: '/api/admin/session',
    headers: { origin: 'https://attacker.example' },
    body: JSON.stringify({ email: 'admin@example.invalid', password: 'fictional-password' }),
  });
  assert.equal(response.statusCode, 403);
});
