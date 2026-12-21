// api/_invtoken.js — signed sessions for the inventory page (not a route: Vercel skips "_" files).
// Separate from the admin login: signed with INVENTORY_PASSWORD, so volunteers who know the team
// password can use inventory without admin access. Changing that password signs everyone out.
import crypto from 'crypto';

const DAYS = 30;

function key() {
  const pw = process.env.INVENTORY_PASSWORD;
  if (!pw) return null;
  return crypto.createHmac('sha256', 'jesusbarn-inventory-token').update(pw + '|' + (process.env.TOKEN_SALT || '')).digest();
}

function sign(payload, k) {
  return crypto.createHmac('sha256', k).update(payload).digest('base64url');
}

export function makeInvToken() {
  const k = key();
  if (!k) return null;
  const expiry = String(Date.now() + DAYS * 24 * 60 * 60 * 1000);
  return `${expiry}.${sign('inv.' + expiry, k)}`;
}

export function checkInvToken(token) {
  const k = key();
  if (!k || typeof token !== 'string') return false;
  const [expiry, sig] = token.split('.');
  if (!expiry || !sig || !/^\d+$/.test(expiry) || Date.now() > Number(expiry)) return false;
  const want = Buffer.from(sign('inv.' + expiry, k));
  const got = Buffer.from(sig);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

export function samePassword(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
