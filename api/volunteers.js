// api/volunteers.js — admin-only: volunteer signups (and the old homepage signups) from Supabase.
import { checkToken, tokenFrom } from './_token.js';
import { sb, fmtDate } from './_sb.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!checkToken(tokenFrom(req))) return res.status(401).json({ error: 'Not signed in' });
  try {
    const [vols, old] = await Promise.all([
      sb('volunteers?select=*&order=created_at.desc&limit=2000'),
      sb('legacy_signups?select=*&order=created_at.desc&limit=2000'),
    ]);
    return res.json({
      volunteers: vols.map(v => ({ name: v.name, phone: v.phone, email: v.email, address: v.address || '', city: v.city || '', zip: v.zip || '',
        contactPref: (v.contact_pref || []).join(', '), bestTime: v.best_time || '', story: v.story || '', church: v.church || '',
        scripture: v.scripture || '', why: v.why || '', ideas: v.ideas || '', concerns: v.concerns || '', prayer: v.prayer || '',
        serveAreas: (v.serve_areas || []).join('; '), other: v.other || '', date: fmtDate(v.created_at) })),
      legacy: old.map(s => ({ name: s.name, email: s.email, phone: s.phone, role: s.role, message: s.message, date: fmtDate(s.created_at) })),
    });
  } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
}
