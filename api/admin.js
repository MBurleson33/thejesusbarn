// api/admin.js — admin-only actions for the Community Wall, BLESSing Fund and banner (admin.thejesusbarn.org).
// Checks the admin login, then reads/writes Supabase with the server's secret key.
import { checkToken, tokenFrom } from './_token.js';
import { sb, q, clean } from './_sb.js';
import { sendTopic, fcmReady } from './_fcm.js';

const WALL = ['pending', 'approved', 'featured', 'rejected'];
const NEED = ['pending', 'approved', 'met', 'rejected'];

async function wallList() {
  const rows = await sb('wall_posts?select=id,name,location,message,status,anonymous&order=created_at.asc&limit=2000');
  return rows.map(r => ({ id: r.id, name: r.name + (r.anonymous ? ' (posted anonymously)' : ''), location: r.location || '', message: r.message, status: r.status }));
}
async function needsList() {
  const needs = await sb('needs?select=id,first_name,description,status&order=created_at.asc&limit=2000');
  const priv = needs.length ? await sb(`need_private?need_id=in.(${needs.map(n => q(n.id)).join(',')})&select=*`) : [];
  const p = Object.fromEntries(priv.map(x => [x.need_id, x]));
  return needs.map(n => ({ id: n.id, firstName: n.first_name, description: n.description, status: n.status,
    situation: p[n.id]?.situation || '', prayer: p[n.id]?.prayer || '', submitter: p[n.id]?.submitter_name || '',
    submitterPhone: p[n.id]?.submitter_phone || '', submitterEmail: p[n.id]?.submitter_email || '',
    lastName: p[n.id]?.their_last_name || '', theirPhone: p[n.id]?.their_phone || '', theirEmail: p[n.id]?.their_email || '' }));
}
async function announcement() {
  const [a] = await sb('announcements?select=text,link_label,link_target,active&order=created_at.desc&limit=1');
  return a ? { text: a.text, active: a.active, linkLabel: a.link_label || '', linkTarget: a.link_target || '' } : { text: '', active: false, linkLabel: '', linkTarget: '' };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!checkToken(tokenFrom(req))) return res.status(401).json({ error: 'Not signed in' });
  const { action, id, status, announcement: a, fields: f = {} } = req.body || {};
  try {
    switch (action) {
      case 'adm-wall-list': return res.json({ posts: await wallList() });
      case 'adm-wall-set':
        if (!WALL.includes(status)) return res.status(400).json({ error: 'Unknown status.' });
        await sb(`wall_posts?id=eq.${q(id)}`, { method: 'PATCH', body: { status }, prefer: 'return=minimal' });
        return res.json({ posts: await wallList() });
      case 'adm-wall-edit': {
        const name = clean(f.name, 60), message = clean(f.message, 400);
        if (!name || !message) return res.status(400).json({ error: 'A name and message are required.' });
        await sb(`wall_posts?id=eq.${q(id)}`, { method: 'PATCH', body: { name, location: clean(f.location, 60) || null, message }, prefer: 'return=minimal' });
        return res.json({ posts: await wallList() });
      }
      case 'adm-wall-delete':
        await sb(`wall_posts?id=eq.${q(id)}`, { method: 'DELETE', prefer: 'return=minimal' });
        return res.json({ posts: await wallList() });
      case 'adm-needs-list': return res.json({ entries: await needsList() });
      case 'adm-needs-set':
        if (!NEED.includes(status)) return res.status(400).json({ error: 'Unknown status.' });
        await sb(`needs?id=eq.${q(id)}`, { method: 'PATCH', body: { status, met_at: status === 'met' ? new Date().toISOString() : null }, prefer: 'return=minimal' });
        return res.json({ entries: await needsList() });
      case 'adm-needs-edit': {
        const firstName = clean(f.firstName, 40), description = clean(f.description, 240);
        if (!firstName || !description) return res.status(400).json({ error: 'A first name and description are required.' });
        await sb(`needs?id=eq.${q(id)}`, { method: 'PATCH', body: { first_name: firstName, description }, prefer: 'return=minimal' });
        // the private details live in their own table (one row per need); create it if it's somehow missing
        await sb('need_private?on_conflict=need_id', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: {
          need_id: id, their_last_name: clean(f.lastName, 40), their_phone: clean(f.theirPhone, 30) || null, their_email: clean(f.theirEmail, 120) || null,
          situation: clean(f.situation, 1000), prayer: clean(f.prayer, 600) || null,
          submitter_name: clean(f.submitter, 80), submitter_phone: clean(f.submitterPhone, 30), submitter_email: clean(f.submitterEmail, 120) } });
        return res.json({ entries: await needsList() });
      }
      case 'adm-needs-delete':
        await sb(`needs?id=eq.${q(id)}`, { method: 'DELETE', prefer: 'return=minimal' });
        return res.json({ entries: await needsList() });
      case 'adm-announce-get': return res.json({ announcement: await announcement() });
      case 'adm-announce-save': {
        const text = clean(a?.text, 200), linkLabel = clean(a?.linkLabel, 40), linkTarget = clean(a?.linkTarget, 300);
        if (linkTarget && !/^(\/|#|https?:\/\/|mailto:|tel:)/i.test(linkTarget)) return res.status(400).json({ error: 'Link Target should start with /, #, https://, mailto: or tel:' });
        // One current banner, shared with the app: switch the old one off, save the new one.
        await sb('announcements?active=eq.true', { method: 'PATCH', body: { active: false }, prefer: 'return=minimal' });
        if (text) await sb('announcements', { method: 'POST', body: { text, link_label: linkLabel || null, link_target: linkTarget || null, active: !!a?.active }, prefer: 'return=minimal' });
        return res.json({ ok: true });
      }
      case 'adm-push-send': { // a notification to everyone with the app who has that kind turned on
        if (!fcmReady()) return res.status(400).json({ error: 'Phone notifications are not set up yet (FIREBASE_SERVICE_ACCOUNT in Vercel).' });
        const title = clean(f.title, 80), body = clean(f.body, 200), topic = clean(f.topic, 20) || 'news';
        if (!title) return res.status(400).json({ error: 'Add a title.' });
        if (!['news', 'gatherings', 'needs'].includes(topic)) return res.status(400).json({ error: 'Pick who gets it.' });
        const route = { news: '#/home', gatherings: '#/events', needs: '#/care' }[topic];
        await sendTopic(topic, { title, body, route });
        return res.json({ ok: true });
      }
    }
    return res.status(400).json({ error: 'Unknown action' });
  } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
}
