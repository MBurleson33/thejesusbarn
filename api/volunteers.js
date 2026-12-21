// api/volunteers.js — admin-only: volunteer signups (and the old homepage signups) from Supabase.
// No action (or "vol-list") lists them; "vol-edit" and "vol-delete" change one volunteer.
import { checkToken, tokenFrom } from './_token.js';
import { sb, q, clean, fmtDate } from './_sb.js';

async function list() {
  const [vols, old] = await Promise.all([
    sb('volunteers?select=*&order=created_at.desc&limit=2000'),
    sb('legacy_signups?select=*&order=created_at.desc&limit=2000'),
  ]);
  return {
    volunteers: vols.map(v => ({ id: v.id, name: v.name, phone: v.phone, email: v.email, address: v.address || '', city: v.city || '', zip: v.zip || '',
      contactPref: (v.contact_pref || []).join(', '), bestTime: v.best_time || '', story: v.story || '', church: v.church || '',
      scripture: v.scripture || '', why: v.why || '', ideas: v.ideas || '', concerns: v.concerns || '', prayer: v.prayer || '',
      serveAreas: (v.serve_areas || []).join('; '), other: v.other || '', date: fmtDate(v.created_at) })),
    legacy: old.map(s => ({ name: s.name, email: s.email, phone: s.phone, role: s.role, message: s.message, date: fmtDate(s.created_at) })),
  };
}
const split = (s, sep) => String(s || '').split(sep).map(x => x.trim()).filter(Boolean).slice(0, 200);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!checkToken(tokenFrom(req))) return res.status(401).json({ error: 'Not signed in' });
  const { action, id, fields: f = {} } = req.body || {};
  try {
    if (action === 'vol-edit') {
      const name = clean(f.name, 80), phone = clean(f.phone, 30), email = clean(f.email, 120);
      if (!name || !phone || !email) return res.status(400).json({ error: 'Name, phone and email are required.' });
      const t = k => clean(f[k], 2000) || null;
      await sb(`volunteers?id=eq.${q(id)}`, { method: 'PATCH', prefer: 'return=minimal', body: {
        name, phone, email, address: t('address'), city: clean(f.city, 60) || null, zip: clean(f.zip, 12) || null,
        contact_pref: split(f.contactPref, ','), best_time: t('bestTime'), story: t('story'), church: t('church'), scripture: t('scripture'),
        why: t('why'), ideas: t('ideas'), concerns: t('concerns'), prayer: t('prayer'), serve_areas: split(f.serveAreas, ';'), other: t('other') } });
    } else if (action === 'vol-delete') {
      await sb(`volunteers?id=eq.${q(id)}`, { method: 'DELETE', prefer: 'return=minimal' });
    } else if (action && action !== 'vol-list') {
      return res.status(400).json({ error: 'Unknown action' });
    }
    return res.json(await list());
  } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
}
