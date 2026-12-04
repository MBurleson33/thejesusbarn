// api/_token.js — signed admin session tokens (not a route: Vercel skips files starting with "_").
// The token never contains the password. It's "<expiry>.<signature>", signed with a key derived
// from ADMIN_PASSWORD (+ TOKEN_SALT), so changing the password logs everyone out.
import crypto from 'crypto';

const HOURS = 8;

function key() {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return null;
  return crypto.createHmac('sha256', 'jesusbarn-admin-token').update(pw + '|' + (process.env.TOKEN_SALT || '')).digest();
}

function sign(payload, k) {
  return crypto.createHmac('sha256', k).update(payload).digest('base64url');
}

export function makeToken() {
  const k = key();
  if (!k) return null;
  const expiry = String(Date.now() + HOURS * 60 * 60 * 1000);
  return `${expiry}.${sign(expiry, k)}`;
}

export function checkToken(token) {
  const k = key();
  if (!k || typeof token !== 'string') return false;
  const [expiry, sig] = token.split('.');
  if (!expiry || !sig || !/^\d+$/.test(expiry) || Date.now() > Number(expiry)) return false;
  const want = Buffer.from(sign(expiry, k));
  const got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

// Reads "Authorization: Bearer <token>" (or a token field in a POST body).
export function tokenFrom(req) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7);
  return (req.body && req.body.token) || null;
}
