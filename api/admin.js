// api/admin.js — admin-only actions for the Community Wall, Needs Wall (BLESSing Fund) and
// announcement banner. Checks the admin login, then calls Apps Script with INVENTORY_KEY.
// The public script address can no longer approve/delete posts or read nominee details.
import { checkToken, tokenFrom } from './_token.js';

const DEFAULT_SCRIPT_URL = 'https://script.google.com/macros/s/AKfycbycmcGiPFA0Pfj0w1G8QVWeR_UpOmu2DNhpY8TXMQigL8-HJPHjDi7E0mdRVw4FXoMusQ/exec';
// action → the list the script must send back (null = just { ok: true })
const ACTIONS = {
  'adm-wall-list': 'posts', 'adm-wall-set': 'posts', 'adm-wall-delete': 'posts',
  'adm-needs-list': 'entries', 'adm-needs-set': 'entries', 'adm-needs-delete': 'entries',
  'adm-announce-save': null,
};

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!checkToken(tokenFrom(req))) return res.status(401).json({ error: 'Not signed in' });

  const key = process.env.INVENTORY_KEY;
  if (!key) return res.status(500).json({ error: 'INVENTORY_KEY is not set in Vercel.' });

  const { action, id, status, announcement } = req.body || {};
  if (!(action in ACTIONS)) return res.status(400).json({ error: 'Unknown action' });

  try {
    const r = await fetch(process.env.SCRIPT_URL || DEFAULT_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, id, status, announcement, key }),
      redirect: 'follow',
    });
    const text = await r.text();
    let data;
    try { data = JSON.parse(text); }
    catch { return res.status(502).json({ error: 'The Google Sheet didn’t answer. Is the latest script deployed?' }); }
    const want = ACTIONS[action];
    if (!data.error && (want ? !Array.isArray(data[want]) : !data.ok)) {
      return res.status(502).json({ error: 'The Google Sheet answered, but it’s running an older version of the script. In Apps Script, paste in the latest Code.gs, then Deploy → Manage deployments → Edit → New version → Deploy.' });
    }
    return res.status(data.error ? 400 : 200).json(data);
  } catch (e) {
    return res.status(502).json({ error: 'Could not reach the Google Sheet.' });
  }
}
