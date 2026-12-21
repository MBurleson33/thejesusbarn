// api/inventory.js — bridge between the inventory page (inventory.thejesusbarn.org) and Google Apps Script.
// The browser never talks to Apps Script directly for inventory: this route checks the team-password
// session first, then forwards the request with a shared INVENTORY_KEY that the script verifies.
import { tokenFrom } from './_token.js';
import { checkInvToken } from './_invtoken.js';

const DEFAULT_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbycmcGiPFA0Pfj0w1G8QVWeR_UpOmu2DNhpY8TXMQigL8-HJPHjDi7E0mdRVw4FXoMusQ/exec';
const ACTIONS = ['inv-list', 'inv-save', 'inv-delete', 'inv-use', 'inv-unuse', 'inv-bulk'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!checkInvToken(tokenFrom(req))) return res.status(401).json({ error: 'Not signed in' });

  const key = process.env.INVENTORY_KEY;
  if (!key) return res.status(500).json({ error: 'INVENTORY_KEY is not set in Vercel.' });

  const { action, item, items, id, use } = req.body || {};
  if (!ACTIONS.includes(action)) return res.status(400).json({ error: 'Unknown action' });

  try {
    // Apps Script answers a POST with a redirect; fetch follows it to read the JSON reply.
    const r = await fetch(process.env.SCRIPT_URL || DEFAULT_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, item, items, id, use, key }),
      redirect: 'follow',
    });
    const text = await r.text();
    let data;
    try { data = JSON.parse(text); }
    catch { return res.status(502).json({ error: 'The Google Sheet didn’t answer. Is the inventory script deployed?' }); }
    if (!data.error && !Array.isArray(data.items)) {
      return res.status(502).json({ error: 'The Google Sheet answered, but it’s running an older version of the script. In Apps Script, paste in the latest Code.gs, then Deploy → Manage deployments → Edit → New version → Deploy.' });
    }
    return res.status(data.error ? 400 : 200).json(data);
  } catch (e) {
    return res.status(502).json({ error: 'Could not reach the Google Sheet.' });
  }
}
