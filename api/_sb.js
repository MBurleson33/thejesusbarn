// api/_sb.js — the website's server talks to Supabase (not a route: Vercel skips "_" files).
// Uses the SECRET key, which skips Row Level Security, so only server code may import this.
const BASE = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = process.env.SUPABASE_SECRET_KEY || '';

export const sbReady = () => !!(BASE && KEY);
export const q = encodeURIComponent;

export async function sb(path, { method = 'GET', body, prefer } = {}) {
  if (!sbReady()) throw Object.assign(new Error('SUPABASE_URL / SUPABASE_SECRET_KEY are not set in Vercel.'), { status: 500 });
  // New secret keys (sb_secret_…) go on apikey only; a legacy service_role key is a JWT and also needs Authorization.
  const headers = { apikey: KEY, 'Content-Type': 'application/json' };
  if (KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${KEY}`;
  if (prefer) headers.Prefer = prefer;
  const r = await fetch(`${BASE}/rest/v1/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!r.ok) {
    console.error('Supabase', method, path.split('?')[0], r.status, data);
    // 409 = duplicate or a link to something that no longer exists; callers can explain those
    throw Object.assign(new Error('The database had a problem. Please try again.'), { status: r.status === 409 ? 409 : 502, code: data?.code });
  }
  return data;
}

// Small helpers for tidy input
export const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
export const fmtDate = (iso, withTime = false) => {
  if (!iso) return '';
  const d = new Date(iso);
  return withTime
    ? d.toLocaleString('en-US', { timeZone: 'America/Chicago' })
    : d.toLocaleDateString('en-US', { timeZone: 'America/Chicago' });
};
export const ymdHm = iso => { // "2026-12-21 13:40" in Oklahoma time (inventory page format)
  if (!iso) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    .formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
};
