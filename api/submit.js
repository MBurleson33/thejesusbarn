// api/submit.js — every public form on the site posts here: wall, BLESSing Fund nomination,
// volunteer and contact. Saves to Supabase, then emails hello@thejesusbarn.org.
import { sb, clean } from './_sb.js';
import { notify, card } from './_mail.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ADMIN = 'https://admin.thejesusbarn.org';
const bad = (res, msg) => res.status(400).json({ error: msg });

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const b = req.body || {};
  if (b.website) return res.status(200).json({ ok: true }); // honeypot: a bot filled the hidden field

  try {
    switch (b.form) {
      case 'wall': {
        const name = clean(b.name, 60), location = clean(b.location, 60), message = clean(b.message, 400);
        if (!name || !message) return bad(res, 'Please add your name and a message.');
        await sb('wall_posts', { method: 'POST', body: { name, location: location || null, message }, prefer: 'return=minimal' });
        await notify(`💬 New Community Wall post — ${name}`, card('New wall post', 'Waiting for your approval', [
          ['', [['Name', name], ['From', location], ['Message', `“${message}”`, { italic: true }]]],
        ], `Approve or delete it at <a href="${ADMIN}/#wall">admin.thejesusbarn.org</a>.`));
        break;
      }
      case 'need': {
        const f = {
          submitter: clean(b.submitter, 80), submitterPhone: clean(b.submitterPhone, 30), submitterEmail: clean(b.submitterEmail, 120),
          firstName: clean(b.firstName, 40), lastName: clean(b.lastName, 40), theirPhone: clean(b.theirPhone, 30), theirEmail: clean(b.theirEmail, 120),
          description: clean(b.description, 240), situation: clean(b.situation, 1000), prayer: clean(b.prayer, 600),
        };
        if (!f.submitter || !f.submitterPhone || !f.submitterEmail || !f.firstName || !f.lastName || !f.description || !f.situation)
          return bad(res, 'Please fill in all required fields.');
        if (!EMAIL_RE.test(f.submitterEmail)) return bad(res, 'Please enter a valid email address.');
        await sb('rpc/submit_need', { method: 'POST', body: {
          p_submitter_name: f.submitter, p_submitter_phone: f.submitterPhone, p_submitter_email: f.submitterEmail,
          p_first_name: f.firstName, p_last_name: f.lastName, p_their_phone: f.theirPhone || null, p_their_email: f.theirEmail || null,
          p_description: f.description, p_situation: f.situation, p_prayer: f.prayer || null } });
        await notify(`🙏 New BLESSing Fund nomination — ${f.firstName}`, card('New BLESSing Fund nomination', 'Waiting for your approval', [
          ['Submitted by', [['Name', f.submitter], ['Phone', f.submitterPhone], ['Email', f.submitterEmail]]],
          ['Person in need', [['Name', `${f.firstName} ${f.lastName}`], ['Phone', f.theirPhone], ['Email', f.theirEmail],
            ['Description', f.description], ['Situation', f.situation], ['Prayer', f.prayer && `“${f.prayer}”`, { italic: true }]]],
        ], `Approve it at <a href="${ADMIN}/#needswall">admin.thejesusbarn.org</a>.`));
        break;
      }
      case 'volunteer': {
        const v = k => clean(b[k], 2000);
        const name = clean(b.name, 80), phone = clean(b.phone, 30), email = clean(b.email, 120);
        if (!name || !phone || !email) return bad(res, 'Please fill in your name, phone number, and email.');
        if (!EMAIL_RE.test(email)) return bad(res, 'Please enter a valid email address.');
        const list = (s, sep) => String(s || '').split(sep).map(x => x.trim()).filter(Boolean).slice(0, 200);
        const row = { name, phone, email, address: v('address'), city: clean(b.city, 60), zip: clean(b.zip, 12),
          contact_pref: list(b.contactPref, ','), best_time: v('bestTime'), story: v('story'), church: v('church'),
          scripture: v('scripture'), why: v('why'), ideas: v('ideas'), concerns: v('concerns'), prayer: v('prayer'),
          serve_areas: list(b.serveAreas, ';'), other: v('other') };
        await sb('volunteers', { method: 'POST', body: row, prefer: 'return=minimal' });
        const areas = {};
        row.serve_areas.forEach(a => { const i = a.indexOf(':'); const c = i > 0 ? a.slice(0, i).trim() : 'Other'; (areas[c] = areas[c] || []).push(i > 0 ? a.slice(i + 1).trim() : a); });
        await notify(`🙌 New Volunteer — ${name}`, card('New volunteer application', null, [
          ['Contact', [['Name', name], ['Phone', phone], ['Email', email], ['Address', [row.address, row.city, row.zip].filter(Boolean).join(', ')],
            ['Contact pref.', row.contact_pref.join(', ')], ['Best time', row.best_time]]],
          ['Their story', [['Jesus story', row.story], ['Church', row.church], ['Fav. scripture', row.scripture], ['Why volunteer', row.why]]],
          ['Where they want to serve', Object.entries(areas).map(([c, r]) => [c, r.join(', ')])],
          ['Ideas, concerns & prayer', [['Ideas', row.ideas], ['Concerns', row.concerns], ['Prayer request', row.prayer, { italic: true }], ['Other', row.other]]],
        ], `See every volunteer at <a href="${ADMIN}/#volunteers">admin.thejesusbarn.org</a>.`));
        break;
      }
      case 'contact': {
        const name = clean(b.name, 80), email = clean(b.email, 120), message = clean(b.message, 2000);
        if (!name || !EMAIL_RE.test(email) || !message) return bad(res, 'Please add your name, a valid email and a message.');
        await sb('contact_messages', { method: 'POST', body: { name, email, message }, prefer: 'return=minimal' });
        await notify(`✉️ New Message — ${name}`, card('New contact message', null, [['', [['Name', name], ['Email', email], ['Message', message]]]],
          'Reply straight to this person at the email above.'));
        break;
      }
      case 'deletion': { // account / data deletion request (thejesusbarn.org/delete-account)
        const name = clean(b.name, 80), email = clean(b.email, 120), details = clean(b.details, 1000);
        const scope = { account: 'Delete my whole account and its data', 'account+posts': 'Delete my account and remove my wall posts and prayer requests', data: 'Delete some of my data, keep my account' }[b.scope];
        if (!name || !EMAIL_RE.test(email) || !scope) return bad(res, 'Please add your name and a valid email.');
        await sb('contact_messages', { method: 'POST', body: { name, email, message: `DELETION REQUEST: ${scope}${details ? '\n\n' + details : ''}` }, prefer: 'return=minimal' });
        await notify(`🗑️ Deletion request — ${name}`, card('Account / data deletion request', 'Please complete within 30 days and reply to the person.', [['', [['Name', name], ['Email', email], ['Request', scope], ['Details', details || '—']]]],
          'To delete an app account: Supabase → Authentication → Users → find the email → Delete user.'));
        break;
      }
      default: return bad(res, 'Unknown form.');
    }
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(e.status || 500).json({ error: e.status === 500 ? e.message : 'Something went wrong saving that. Please try again or email hello@thejesusbarn.org.' });
  }
}
