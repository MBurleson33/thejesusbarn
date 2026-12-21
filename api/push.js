// api/push.js — Supabase calls this when something worth a phone notification happens
// (database triggers in barn-app/supabase/push.sql). It re-reads the row itself, so the
// request only says WHAT changed, and each thing is announced once (push_log).
import { sb, q } from './_sb.js';
import { sendTopic, fcmReady } from './_fcm.js';

const TZ = 'America/Chicago';
const when = iso => new Date(iso).toLocaleString('en-US', { timeZone: TZ, weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const cut = (s, n) => (s = String(s || '').trim()).length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;

async function once(key) {
  // Insert fails (409) if this was already sent
  try { await sb('push_log', { method: 'POST', body: { key }, prefer: 'return=minimal' }); return true; }
  catch (e) { if (e.status === 409) return false; throw e; }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { table, id, key } = req.body || {};
  if (!key || !id || !/^[0-9a-f-]{36}$/i.test(String(id))) return res.status(400).json({ error: 'Bad request' });
  try {
    const [s] = await sb('push_settings?name=eq.hook&select=value');
    if (!s || s.value !== key) return res.status(401).json({ error: 'Not allowed' });
    if (!fcmReady()) return res.json({ skipped: 'FIREBASE_SERVICE_ACCOUNT not set' });

    if (table === 'events') {
      const [e] = await sb(`events?id=eq.${q(id)}&select=title,starts_at,location`);
      if (!e || new Date(e.starts_at) < new Date()) return res.json({ skipped: true });
      if (!(await once(`event:${id}`))) return res.json({ skipped: 'sent before' });
      await sendTopic('gatherings', { title: `New gathering: ${cut(e.title, 60)}`, body: `${when(e.starts_at)} · ${e.location || 'The Barn'}`, route: '#/events' });
    } else if (table === 'needs') {
      const [n] = await sb(`needs?id=eq.${q(id)}&select=first_name,description,status`);
      if (!n) return res.json({ skipped: true });
      if (n.status === 'pending') {
        if (!(await once(`need-review:${id}`))) return res.json({ skipped: 'sent before' });
        await sendTopic('review', { title: 'New need to review', body: 'Someone shared a need for the BLESSing Fund. Open the app to review it.', route: '#/admin' });
      } else if (n.status === 'approved') {
        if (!(await once(`need:${id}`))) return res.json({ skipped: 'sent before' });
        await sendTopic('needs', { title: `${cut(n.first_name, 30)} could use a hand`, body: cut(n.description, 160), route: '#/care' });
      } else return res.json({ skipped: true });
    } else if (table === 'wall_posts') {
      const [w] = await sb(`wall_posts?id=eq.${q(id)}&select=status`);
      if (!w || w.status !== 'pending') return res.json({ skipped: true });
      if (!(await once(`wall-review:${id}`))) return res.json({ skipped: 'sent before' });
      // No content in the alert: anyone could subscribe to this topic
      await sendTopic('review', { title: 'New wall post to review', body: 'A new post is waiting for approval.', route: '#/admin' });
    } else return res.status(400).json({ error: 'Unknown table' });
    return res.json({ ok: true });
  } catch (e) { return res.status(e.status || 500).json({ error: e.message }); }
}
