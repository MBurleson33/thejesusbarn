// api/inventory-auth.js — team password login for the inventory page.
import { makeInvToken, samePassword } from './_invtoken.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const correct = process.env.INVENTORY_PASSWORD;
  if (!correct) return res.status(500).json({ error: 'INVENTORY_PASSWORD is not set in Vercel.' });
  const { password } = req.body || {};
  if (!samePassword(password, correct)) {
    await new Promise(r => setTimeout(r, 1000)); // slows down password guessing
    return res.status(401).json({ success: false });
  }
  return res.status(200).json({ success: true, token: makeInvToken() });
}
