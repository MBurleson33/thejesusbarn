// api/migrate.js — ONE-TIME copy of everything in the Google Sheet into Supabase.
// Admin login required. Reads the Sheet through the existing key-checked Apps Script routes.
// Records itself in site_migrations ('sheets-v1') and refuses to run a second time.
import { checkToken, tokenFrom } from './_token.js';
import { sb, clean } from './_sb.js';

const SCRIPT_URL = process.env.SCRIPT_URL || 'https://script.google.com/macros/s/AKfycbycmcGiPFA0Pfj0w1G8QVWeR_UpOmu2DNhpY8TXMQigL8-HJPHjDi7E0mdRVw4FXoMusQ/exec';
const BANNER_CSV = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vQFmaX_W16oQbNcqNjjTxjGCT-sCRO-g-BlRgxtS4TOrfkoybpt0Xi7fxrMQTAl5uXvdEHfU3gHqn3S/pub?gid=124696312&single=true&output=csv';
const MARK = 'sheets-v1';

async function sheet(action) {
  const r = await fetch(SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, key: process.env.INVENTORY_KEY }), redirect: 'follow' });
  const d = JSON.parse(await r.text());
  if (d.error) throw new Error(`Google Sheet (${action}): ${d.error}`);
  return d;
}
// "12/9/2026" or "5/17/2026, 9:14:26 PM" or "2026-12-21 13:40" (all Oklahoma time) → ISO
function when(s) {
  s = String(s || '').trim(); if (!s) return undefined;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/);
  if (m) return new Date(`${m[1]}-${m[2]}-${m[3]}T${(m[4] || '12').padStart(2, '0')}:${m[5] || '00'}:00-06:00`).toISOString();
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AP]M)?)?/i);
  if (m) {
    let hr = Number(m[4] || 12); if (m[7]) hr = (hr % 12) + (/p/i.test(m[7]) ? 12 : 0);
    return new Date(`${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}T${String(hr).padStart(2, '0')}:${m[5] || '00'}:${m[6] || '00'}-06:00`).toISOString();
  }
  const d = new Date(s); return isNaN(d) ? undefined : d.toISOString();
}
const list = (s, sep) => String(s || '').split(sep).map(x => x.trim()).filter(Boolean);
const status = (s, allowed, dflt) => allowed.includes(String(s || '').toLowerCase()) ? String(s).toLowerCase() : dflt;
function parseCSV(t) { return t.trim().split('\n').map(l => { const c = []; let cur = '', qt = false; for (const ch of l) { if (ch === '"') qt = !qt; else if (ch === ',' && !qt) { c.push(cur); cur = ''; } else cur += ch; } c.push(cur); return c.map(x => x.trim()); }); }

// Every row written is remembered, so a failure partway can undo the whole copy (all-or-nothing).
let written = [];
async function put(table, body) {
  const rows = await sb(`${table}?select=id`, { method: 'POST', body, prefer: 'return=representation' });
  const list = Array.isArray(rows) ? rows : [rows];
  written.push({ table, ids: list.map(r => r.id) });
  return list;
}
async function undo() {
  for (const { table, ids } of written.reverse()) {
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100).map(x => `"${String(x).replace(/"/g, '')}"`).join(',');
      await sb(`${table}?id=in.(${encodeURIComponent(chunk)})`, { method: 'DELETE', prefer: 'return=minimal' }).catch(e => console.error('undo', table, e.message));
    }
  }
}

export default async function handler(req, res) {
  written = [];
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!checkToken(tokenFrom(req))) return res.status(401).json({ error: 'Not signed in' });
  try {
    const done = await sb(`site_migrations?key=eq.${MARK}&select=ran_at,summary`);
    if (done.length) return res.status(409).json({ error: `Already copied on ${new Date(done[0].ran_at).toLocaleString('en-US', { timeZone: 'America/Chicago' })}.`, summary: done[0].summary });
    if (!process.env.INVENTORY_KEY) return res.status(500).json({ error: 'INVENTORY_KEY is not set in Vercel.' });

    // 1. Read everything first, so a Sheet problem stops us before anything is written
    const [wall, needs, vols, inv] = await Promise.all([sheet('adm-wall-list'), sheet('adm-needs-list'), sheet('vol-list'), sheet('inv-list')]);
    let banner = null;
    try {
      const kv = Object.fromEntries(parseCSV(await (await fetch(BANNER_CSV)).text()).map(r => [r[0], r[1] || '']));
      if (kv.text) banner = { text: clean(kv.text, 200), active: String(kv.active).toLowerCase() === 'true', link_label: kv.linkLabel || null, link_target: kv.linkTarget || null };
    } catch { /* banner is optional */ }
    const n = { wall: 0, needs: 0, volunteers: 0, oldSignups: 0, inventoryItems: 0, inventoryUses: 0, banner: 0, skipped: [] };

    // 2. Community wall
    const posts = (wall.posts || []).filter(p => p.message).map(p => ({
      name: clean(p.name, 60) || 'Friend', location: clean(p.location, 60) || null, message: clean(p.message, 400),
      status: status(p.status, ['pending', 'approved', 'featured'], 'pending') }));
    if (posts.length) await put('wall_posts', posts);
    n.wall = posts.length;

    // 3. BLESSing Fund nominations (public part + private details)
    for (const e of needs.entries || []) {
      if (!e.description && !e.firstName) { n.skipped.push('a blank nomination'); continue; }
      const [row] = await put('needs', {
        first_name: clean(e.firstName, 40) || 'Friend', description: clean(e.description, 240) || '(no description)',
        status: status(e.status, ['pending', 'approved', 'met'], 'pending'), met_at: String(e.status).toLowerCase() === 'met' ? new Date().toISOString() : null });
      await sb('need_private', { method: 'POST', prefer: 'return=minimal', body: {
        need_id: row.id, submitter_name: clean(e.submitter, 80), submitter_phone: clean(e.submitterPhone, 30), submitter_email: clean(e.submitterEmail, 120),
        their_last_name: clean(e.lastName, 40), their_phone: clean(e.theirPhone, 30) || null, their_email: clean(e.theirEmail, 120) || null,
        situation: clean(e.situation, 1000), prayer: clean(e.prayer, 600) || null } });
      n.needs++;
    }

    // 4. Volunteers + old homepage signups (the Sheet lists them newest first; store oldest first)
    const v = (vols.volunteers || []).slice().reverse().filter(x => x.name || x.email).map(x => ({
      name: clean(x.name, 80), phone: clean(x.phone, 30), email: clean(x.email, 120), address: x.address || null, city: x.city || null, zip: x.zip || null,
      contact_pref: list(x.contactPref, ','), best_time: x.bestTime || null, story: x.story || null, church: x.church || null, scripture: x.scripture || null,
      why: x.why || null, ideas: x.ideas || null, concerns: x.concerns || null, prayer: x.prayer || null, serve_areas: list(x.serveAreas, ';'),
      other: x.other || null, created_at: when(x.date) }));
    if (v.length) await put('volunteers', v);
    n.volunteers = v.length;
    const old = (vols.legacy || []).slice().reverse().filter(x => x.name).map(x => ({
      name: clean(x.name, 80), email: clean(x.email, 120), phone: clean(x.phone, 30), role: clean(x.role, 80), message: clean(x.message, 2000), created_at: when(x.date) }));
    if (old.length) await put('legacy_signups', old);
    n.oldSignups = old.length;

    // 5. Inventory (keeps the same item IDs so the usage history lines up)
    const seen = new Set();
    const items = (inv.items || []).filter(i => { const k = String(i.name || '').trim().toLowerCase(); if (!k || seen.has(k)) { if (k) n.skipped.push(`duplicate item "${i.name}"`); return false; } seen.add(k); return true; })
      .map(i => ({ id: String(i.id), name: clean(i.name, 120), category: clean(i.category, 60), qty: clean(i.qty, 12) || '1', location: clean(i.location, 120), notes: clean(i.notes, 500), created_at: when(i.added) }));
    if (items.length) await put('inventory_items', items); // deleting an item also removes its usage log
    n.inventoryItems = items.length;
    const ids = new Set(items.map(i => i.id));
    const uses = (inv.log || []).filter(l => ids.has(String(l.itemId))).map(l => ({ id: String(l.id), item_id: String(l.itemId),
      used_on: /^\d{4}-\d{2}-\d{2}$/.test(l.date || '') ? l.date : undefined, used_by: clean(l.by, 80), note: clean(l.note, 200), created_at: when(l.logged) }));
    if (uses.length) await put('inventory_log', uses);
    n.inventoryUses = uses.length;

    // 6. Banner
    if (banner) {
      const cur = await sb('announcements?active=eq.true&select=id');
      if (!cur.length) { await put('announcements', banner); n.banner = 1; } // don't replace a banner already set in the app
    }

    await sb('site_migrations', { method: 'POST', body: { key: MARK, summary: n }, prefer: 'return=minimal' });
    return res.json({ ok: true, copied: n });
  } catch (e) {
    console.error('migrate', e);
    const undone = written.length > 0;
    if (undone) await undo();
    return res.status(e.status || 500).json({ error: e.message + (undone ? ' Nothing was kept, so it is safe to try again.' : '') });
  }
}
