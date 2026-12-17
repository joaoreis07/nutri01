import test from 'node:test';
import assert from 'node:assert/strict';
import { createPasswordHash, verifyPassword, cookieHeader, readCookie, isAllowedOrigin, signBookingNotification, verifyBookingNotification } from '../netlify/functions/_shared/security.js';
import { buildBookingEmail } from '../netlify/functions/notify-booking.js';

test('scrypt password hashes verify without storing plaintext', async () => {
  const hash = await createPasswordHash('fictional test password only');
  assert.match(hash, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await verifyPassword('fictional test password only', hash), true);
  assert.equal(await verifyPassword('wrong fictional password', hash), false);
});

test('admin cookie is HttpOnly, SameSite strict, and Secure in HTTPS', () => {
  const cookie = cookieHeader('random-session-token', { secure: true });
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /; Secure/);
  assert.equal(readCookie({ cookie }, 'nara_admin_session'), 'random-session-token');
});

test('origin check accepts only the configured same origin', () => {
  process.env.APP_ORIGIN = 'https://nutri.example';
  assert.equal(isAllowedOrigin({ origin: 'https://nutri.example' }), true);
  assert.equal(isAllowedOrigin({ origin: 'https://evil.example' }), false);
  assert.equal(isAllowedOrigin({}), false);
});

test('short notification token is bound to one appointment and expires', () => {
  process.env.SESSION_SECRET = 'test-secret-with-at-least-32-bytes-long';
  const expiresAt = Date.now() + 60_000;
  const token = signBookingNotification('f0c8d57e-0c93-4bce-932c-9f1e59d635d4', expiresAt);
  assert.equal(verifyBookingNotification('f0c8d57e-0c93-4bce-932c-9f1e59d635d4', token), true);
  assert.equal(verifyBookingNotification('a0c8d57e-0c93-4bce-932c-9f1e59d635d4', token), false);
  assert.equal(verifyBookingNotification('f0c8d57e-0c93-4bce-932c-9f1e59d635d4', token, expiresAt + 1), false);
});

test('notification email escapes HTML fields and strips subject control characters', () => {
  const email = buildBookingEmail({
    name: 'Pessoa\r\nFictícia',
    whatsapp: '43999990000',
    email: 'teste@example.invalid',
    objective: '<script>fictício</script>',
    service: 'Consulta teste',
    price: 100,
    date: '2030-01-02',
    time: '12:00',
  });
  assert.doesNotMatch(email.subject, /[\r\n]/);
  assert.match(email.html, /&lt;script&gt;/);
  assert.doesNotMatch(email.html, /<script>/);
});
