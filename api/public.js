// api/public.js — read-only data for the public pages: ?what=wall | needs | banner
// Only fields that are meant to be public leave the server.
import { sb, q } from './_sb.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=120');
  try {
    switch (req.query.what) {
      case 'wall': {
        // wall_feed already hides real names on anonymous posts and only includes approved/featured
        const rows = await sb('wall_feed?select=display_name,location,message,status&order=created_at.desc&limit=500');
        return res.json({ posts: rows.map(r => ({ name: r.display_name, location: r.location || '', message: r.message, featured: r.status === 'featured' })) });
      }
      case 'needs': {
        const needs = await sb('needs?status=in.(approved,met)&select=id,first_name,description,status&order=created_at.desc&limit=200');
        const priv = needs.length ? await sb(`need_private?need_id=in.(${needs.map(n => q(n.id)).join(',')})&select=need_id,situation,prayer`) : [];
        const byId = Object.fromEntries(priv.map(p => [p.need_id, p]));
        return res.json({ entries: needs.map(n => ({ firstName: n.first_name, description: n.description,
          situation: byId[n.id]?.situation || '', prayer: byId[n.id]?.prayer || '', status: n.status })) });
      }
      case 'banner': {
        const [a] = await sb('announcements?active=eq.true&select=text,link_label,link_target&order=created_at.desc&limit=1');
        return res.json(a ? { text: a.text, active: true, linkLabel: a.link_label || '', linkTarget: a.link_target || '' } : { text: '', active: false, linkLabel: '', linkTarget: '' });
      }
    }
    return res.status(400).json({ error: 'Unknown request' });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(e.status || 500).json({ error: 'Could not load right now.' });
  }
}
