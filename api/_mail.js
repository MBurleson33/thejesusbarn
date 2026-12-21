// api/_mail.js — notification emails to hello@thejesusbarn.org (not a route).
// Sends through Google Workspace SMTP with an app password (SMTP_USER / SMTP_PASS in Vercel).
// If those aren't set, the submission still saves; it just doesn't email.
import nodemailer from 'nodemailer';

let transport = null;
export const h = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function notify(subject, html) {
  const user = process.env.SMTP_USER, pass = process.env.SMTP_PASS;
  if (!user || !pass) { console.warn('Email not sent: SMTP_USER / SMTP_PASS not set'); return false; }
  transport = transport || nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com', port: Number(process.env.SMTP_PORT || 465), secure: true, auth: { user, pass },
  });
  try {
    await transport.sendMail({ from: `"The Jesus Barn Website" <${user}>`, to: process.env.NOTIFY_EMAIL || user, subject, html });
    return true;
  } catch (e) { console.error('Email failed:', e.message); return false; }
}

// One branded layout for every notification. rows: [label, value, {italic, html}]
export function card(title, subtitle, sections, footer) {
  const row = ([label, value, o = {}]) => value ? `<tr>
    <td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-family:Arial,sans-serif;font-size:12px;color:#888;width:140px;letter-spacing:.5px;text-transform:uppercase;vertical-align:top;">${h(label)}</td>
    <td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-family:Georgia,serif;font-size:15px;color:#1c1c1c;${o.italic ? 'font-style:italic;' : ''}">${o.html ? value : h(value).replace(/\n/g, '<br>')}</td></tr>` : '';
  const block = ([heading, rows]) => `<div style="padding:24px 32px;background:#fff;margin-top:8px;">
    ${heading ? `<p style="font-family:Arial,sans-serif;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#888;margin:0 0 12px;">${h(heading)}</p>` : ''}
    <table style="width:100%;border-collapse:collapse;">${rows.map(row).join('')}</table></div>`;
  return `<div style="max-width:620px;margin:0 auto;background:#f5f5f5;">
    <div style="background:#1c1c1c;padding:26px 32px;border-bottom:4px solid #ff0000;">
      <p style="font-family:Arial,sans-serif;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:rgba(255,255,255,.45);margin:0 0 4px;">The Jesus Barn</p>
      <h1 style="font-family:Georgia,serif;font-size:22px;color:#fff;margin:0;">${h(title)}</h1>
      ${subtitle ? `<p style="font-family:Georgia,serif;font-style:italic;font-size:14px;color:rgba(255,255,255,.6);margin:6px 0 0;">${h(subtitle)}</p>` : ''}
    </div>${sections.map(block).join('')}
    <div style="padding:18px 32px;"><p style="font-family:Arial,sans-serif;font-size:12px;color:#999;margin:0;">${footer || 'Sent from thejesusbarn.org'}</p></div></div>`;
}
