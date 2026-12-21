// api/_fcm.js — sends phone notifications through Firebase Cloud Messaging (not a route).
// Needs FIREBASE_SERVICE_ACCOUNT in Vercel: the whole service-account JSON from
// Firebase → Project settings → Service accounts → Generate new private key.
import crypto from 'node:crypto';

let cached = null; // { token, exp }
function account() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT || '';
  if (!raw) throw Object.assign(new Error('FIREBASE_SERVICE_ACCOUNT is not set in Vercel.'), { status: 500 });
  let j;
  try { j = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')); }
  catch { throw Object.assign(new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON. Paste the whole file.'), { status: 500 }); }
  if (!j.client_email || !j.private_key || !j.project_id) throw Object.assign(new Error('FIREBASE_SERVICE_ACCOUNT is missing fields. Paste the whole file.'), { status: 500 });
  return j;
}
export const fcmReady = () => !!process.env.FIREBASE_SERVICE_ACCOUNT;

const b64u = x => Buffer.from(x).toString('base64url');
async function accessToken(a) {
  if (cached && cached.exp > Date.now() + 60e3) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({ iss: a.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = crypto.createSign('RSA-SHA256').update(`${head}.${claim}`).sign(a.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${sig}` }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) { console.error('FCM auth', r.status, j); throw Object.assign(new Error('Could not sign in to Firebase. Check FIREBASE_SERVICE_ACCOUNT.'), { status: 502 }); }
  cached = { token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return cached.token;
}

export const TOPICS = ['gatherings', 'needs', 'news', 'review'];

// Sends one notification to everyone subscribed to a topic.
export async function sendTopic(topic, { title, body, route = '#/home' }) {
  if (!TOPICS.includes(topic)) throw new Error('Unknown topic');
  const a = account();
  const message = {
    topic,
    notification: { title: String(title).slice(0, 100), body: String(body || '').slice(0, 240) },
    data: { route },
    android: { priority: 'high', notification: { channel_id: 'barn', icon: 'ic_stat_barn', color: '#E3342F' } },
    apns: { payload: { aps: { sound: 'default' } } },
  };
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${a.project_id}/messages:send`, {
    method: 'POST', headers: { Authorization: `Bearer ${await accessToken(a)}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error('FCM send', r.status, j); throw Object.assign(new Error('Firebase did not accept the notification.'), { status: 502 }); }
  return j.name;
}
