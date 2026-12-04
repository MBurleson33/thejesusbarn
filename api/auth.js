import crypto from 'crypto';
import { makeToken } from './_token.js';

function same(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const { password } = req.body || {};
  const correct = process.env.ADMIN_PASSWORD;
  if (!correct) {
    return res.status(500).json({ error: 'Server misconfigured' });
  }
  if (!same(password, correct)) {
    await new Promise(r => setTimeout(r, 1000)); // slows down password guessing
    return res.status(401).json({ success: false });
  }
  return res.status(200).json({ success: true, token: makeToken() });
}
