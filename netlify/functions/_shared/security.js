import {
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
export const SESSION_COOKIE = 'nara_admin_session';
export const SESSION_TTL_SECONDS = 8 * 60 * 60;

export function safeEqualText(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function createPasswordHash(password, salt = randomBytes(16)) {
  const N = 16384;
  const r = 8;
  const p = 1;
  const derived = await scrypt(password, salt, 64, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64url')}$${derived.toString('base64url')}`;
}

export async function verifyPassword(password, encoded) {
  const [algorithm, nText, rText, pText, saltText, expectedText, extra] = String(encoded || '').split('$');
  if (algorithm !== 'scrypt' || extra !== undefined || !saltText || !expectedText) return false;
  const N = Number(nText);
  const r = Number(rText);
  const p = Number(pText);
  if (N !== 16384 || r !== 8 || p !== 1) return false;
  try {
    const salt = Buffer.from(saltText, 'base64url');
    const expected = Buffer.from(expectedText, 'base64url');
    if (salt.length < 16 || expected.length !== 64) return false;
    const actual = await scrypt(password, salt, expected.length, { N, r, p, maxmem: 64 * 1024 * 1024 });
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function newSessionToken() {
  return randomBytes(32).toString('base64url');
}

export function digestToken(token) {
  return createHmac('sha256', requireSecret()).update(token).digest('hex');
}

export function digestAttempt(value) {
  return createHmac('sha256', requireSecret()).update(String(value)).digest('hex');
}

export function signBookingNotification(appointmentId, expiresAt) {
  const payload = `${appointmentId}.${expiresAt}`;
  const signature = createHmac('sha256', requireSecret()).update(payload).digest('base64url');
  return `${expiresAt}.${signature}`;
}

export function verifyBookingNotification(appointmentId, token, now = Date.now()) {
  const [expiresText, signature, extra] = String(token || '').split('.');
  const expiresAt = Number(expiresText);
  if (!Number.isSafeInteger(expiresAt) || expiresAt < now || expiresAt > now + 5 * 60_000 || extra !== undefined) {
    return false;
  }
  const expected = signBookingNotification(appointmentId, expiresAt);
  return safeEqualText(expected, `${expiresText}.${signature || ''}`);
}

export function cookieHeader(token, { secure = true, maxAge = SESSION_TTL_SECONDS } = {}) {
  const securePart = secure ? '; Secure' : '';
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${securePart}`;
}

export function readCookie(headers = {}, name = SESSION_COOKIE) {
  const raw = headers.cookie || headers.Cookie || '';
  for (const part of raw.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return '';
}

export function isAllowedOrigin(headers = {}) {
  const configured = process.env.APP_ORIGIN;
  const origin = headers.origin || headers.Origin;
  if (!configured || !origin) return false;
  try {
    return new URL(origin).origin === new URL(configured).origin;
  } catch {
    return false;
  }
}

export function isSecureRequest(headers = {}) {
  const proto = headers['x-forwarded-proto'] || headers['X-Forwarded-Proto'];
  return proto === 'https' || process.env.NODE_ENV === 'production';
}

export function requireSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error('SESSION_SECRET must contain at least 32 bytes');
  return secret;
}
