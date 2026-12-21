// api/inventory.js — the inventory page (inventory.thejesusbarn.org). Team-password session,
// then Supabase with the server's secret key.
import { tokenFrom } from './_token.js';
import { checkInvToken } from './_invtoken.js';
import { sb, q, clean, ymdHm } from './_sb.js';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date()); // yyyy-mm-dd

async function list() {
  const [items, log] = await Promise.all([
    sb('inventory_items?select=*&order=name.asc&limit=5000'),
    sb('inventory_log?select=*&order=used_on.desc,created_at.desc&limit=20000'),
  ]);
  return {
    items: items.map(i => ({ id: i.id, name: i.name, category: i.category, qty: i.qty, location: i.location, notes: i.notes, added: ymdHm(i.created_at) })),
    log: log.map(l => ({ id: l.id, itemId: l.item_id, date: String(l.used_on || '').slice(0, 10), by: l.used_by, note: l.note, logged: ymdHm(l.created_at) })),
  };
}
const itemRow = it => ({ name: clean(it.name, 120), category: clean(it.category, 60), qty: clean(it.qty, 12) || '1', location: clean(it.location, 120), notes: clean(it.notes, 500) });

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!checkInvToken(tokenFrom(req))) return res.status(401).json({ error: 'Not signed in' });
  const { action, item, items, id, use } = req.body || {};
  try {
    switch (action) {
      case 'inv-list': break;
      case 'inv-save': {
        const row = itemRow(item || {});
        if (!row.name) return res.status(400).json({ error: 'Please give the item a name.' });
        if (item.id) await sb(`inventory_items?id=eq.${q(item.id)}`, { method: 'PATCH', body: row, prefer: 'return=minimal' });
        else await sb('inventory_items', { method: 'POST', body: row, prefer: 'return=minimal' });
        break;
      }
      case 'inv-bulk': {
        if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'Nothing to add.' });
        const have = new Set((await sb('inventory_items?select=name')).map(r => r.name.trim().toLowerCase()));
        const rows = [];
        for (const it of items.slice(0, 300)) {
          const r = itemRow(it || {}); const k = r.name.toLowerCase();
          if (!r.name || have.has(k)) continue; have.add(k); rows.push(r);
        }
        if (rows.length) await sb('inventory_items', { method: 'POST', body: rows, prefer: 'return=minimal' });
        break;
      }
      case 'inv-delete':
        await sb(`inventory_items?id=eq.${q(id)}`, { method: 'DELETE', prefer: 'return=minimal' }); // its log goes with it
        break;
      case 'inv-use': {
        const date = /^\d{4}-\d{2}-\d{2}$/.test(use?.date || '') ? use.date : today();
        await sb('inventory_log', { method: 'POST', body: { item_id: String(use?.itemId || ''), used_on: date, used_by: clean(use?.by, 80), note: clean(use?.note, 200) }, prefer: 'return=minimal' });
        break;
      }
      case 'inv-unuse':
        await sb(`inventory_log?id=eq.${q(id)}`, { method: 'DELETE', prefer: 'return=minimal' });
        break;
      default: return res.status(400).json({ error: 'Unknown action' });
    }
    return res.json(await list());
  } catch (e) {
    const msg = e.status !== 409 ? e.message
      : e.code === '23503' ? 'That item no longer exists. Refresh to see the latest.'
      : 'An item with that name already exists.';
    return res.status(e.status || 500).json({ error: msg });
  }
}
