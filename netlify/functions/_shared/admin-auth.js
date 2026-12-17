import { query } from './db.js';
import {
  digestAttempt,
  digestToken,
  isAllowedOrigin,
  newSessionToken,
  readCookie,
  requireSecret,
  verifyPassword,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
} from './security.js';

const WINDOW_MS = 15 * 60_000;
const MAX_ATTEMPTS = 5;

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

export function assertOrigin(event) {
  if (!isAllowedOrigin(event.headers || {})) throw httpError(403, 'Origem não permitida.');
}

export function assertAuthConfiguration() {
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD_HASH || !process.env.APP_ORIGIN) {
    throw httpError(503, 'Autenticação ainda não configurada.');
  }
  requireSecret();
}

export async function loginAdmin(event, input) {
  assertAuthConfiguration();
  assertOrigin(event);
  const email = typeof input?.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = typeof input?.password === 'string' ? input.password : '';
  if (email.length > 254 || password.length > 1024 || !email || !password) {
    throw httpError(400, 'E-mail ou senha inválidos.');
  }

  // Prefer Netlify's client-address header; do not trust an arbitrary X-Forwarded-For value.
  const clientAddress = String(event.headers?.['x-nf-client-connection-ip'] || 'unknown').trim();
  const throttleKey = digestAttempt(clientAddress);
  const throttle = await query(
    `INSERT INTO admin_login_attempts (key_hash, window_started, attempts)
     VALUES ($1, now(), 1)
     ON CONFLICT (key_hash) DO UPDATE SET
       attempts = CASE WHEN admin_login_attempts.window_started <= now() - interval '15 minutes' THEN 1 ELSE admin_login_attempts.attempts + 1 END,
       window_started = CASE WHEN admin_login_attempts.window_started <= now() - interval '15 minutes' THEN now() ELSE admin_login_attempts.window_started END
     RETURNING attempts, window_started`,
    [throttleKey],
  );
  const row = throttle.rows[0];
  if (row.attempts > MAX_ATTEMPTS) {
    const retryAfter = Math.max(1, Math.ceil((new Date(row.window_started).getTime() + WINDOW_MS - Date.now()) / 1000));
    throw Object.assign(httpError(429, 'Muitas tentativas. Aguarde antes de tentar novamente.'), { retryAfter });
  }

  const matchesAccount = email === process.env.ADMIN_EMAIL.trim().toLowerCase();
  const matchesPassword = await verifyPassword(password, process.env.ADMIN_PASSWORD_HASH);
  if (!matchesAccount || !matchesPassword) throw httpError(401, 'E-mail ou senha inválidos.');

  await query('DELETE FROM admin_login_attempts WHERE key_hash = $1', [throttleKey]);
  await query('DELETE FROM admin_sessions WHERE expires_at < now()');
  const token = newSessionToken();
  const tokenHash = digestToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
  await query('INSERT INTO admin_sessions (token_hash, expires_at) VALUES ($1, $2)', [tokenHash, expiresAt]);
  return { token, expiresAt };
}

export async function requireAdmin(event) {
  assertAuthConfiguration();
  const token = readCookie(event.headers || {}, SESSION_COOKIE);
  if (!token || token.length > 128) throw httpError(401, 'Autenticação necessária.');
  const tokenHash = digestToken(token);
  const result = await query(
    'SELECT token_hash FROM admin_sessions WHERE token_hash = $1 AND expires_at > now() LIMIT 1',
    [tokenHash],
  );
  if (!result.rowCount) throw httpError(401, 'Sessão inválida ou expirada.');
  return { token, tokenHash };
}

export async function logoutAdmin(event) {
  assertAuthConfiguration();
  assertOrigin(event);
  const token = readCookie(event.headers || {}, SESSION_COOKIE);
  if (token) await query('DELETE FROM admin_sessions WHERE token_hash = $1', [digestToken(token)]);
}

export function secureCookieOptions(event) {
  const forwardedProto = event.headers?.['x-forwarded-proto'];
  return { secure: forwardedProto === 'https' || process.env.NODE_ENV === 'production' };
}

