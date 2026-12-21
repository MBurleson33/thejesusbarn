function doGet(e) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const action = e.parameter.action || '';

  if (action === 'needs-wall') {
    const sheet = ss.getSheetByName('needswall');
    if (!sheet) return ContentService.createTextOutput(JSON.stringify({ entries: [] })).setMimeType(ContentService.MimeType.JSON);
    const rows = sheet.getDataRange().getValues();
    const entries = rows.slice(1).map(r => ({
      firstName: r[0], description: r[1], situation: r[2], prayer: r[3], status: r[4]
    })).filter(e => e.status === 'approved' || e.status === 'met');
    return ContentService.createTextOutput(JSON.stringify({ entries })).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'needs-wall-all') {
    const sheet = ss.getSheetByName('needswall');
    if (!sheet) return ContentService.createTextOutput(JSON.stringify({ entries: [] })).setMimeType(ContentService.MimeType.JSON);
    const rows = sheet.getDataRange().getValues();
    const entries = rows.slice(1).map(r => ({
      firstName: r[0], description: r[1], situation: r[2], prayer: r[3], status: r[4],
      submitter: r[5] || '', submitterPhone: r[6] || '', submitterEmail: r[7] || '',
      lastName: r[8] || '', theirPhone: r[9] || '', theirEmail: r[10] || ''
    }));
    return ContentService.createTextOutput(JSON.stringify({ entries })).setMimeType(ContentService.MimeType.JSON);
  }

  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}


function doPost(e) {
  // ── PRIVATE ROUTES (site server only, key-checked) ── see bottom of file
  var inv = inventoryRoute(e); if (inv) return inv;   // inventory.thejesusbarn.org
  var vol = volunteersRoute(e); if (vol) return vol;  // admin panel → Volunteers tab

  try {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const data = JSON.parse(e.postData.contents);
  const NOTIFY_EMAIL = 'hello@thejesusbarn.org';
  console.log('doPost action: ' + (data.action || data.sheet || 'unknown'));

  // ── VOLUNTEER ──
  if (data.sheet === 'volunteer') {
    const sheet = ss.getSheetByName('volunteers') || ss.insertSheet('volunteers');
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(['name','phone','email','address','city','zip','contactPref','bestTime','story','church','scripture','why','ideas','concerns','prayer','serveAreas','other','date']);
    }
    sheet.appendRow([
      data.name||'', data.phone||'', data.email||'',
      data.address||'', data.city||'', data.zip||'',
      data.contactPref||'', data.bestTime||'',
      data.story||'', data.church||'', data.scripture||'',
      data.why||'', data.ideas||'', data.concerns||'',
      data.prayer||'', data.serveAreas||'', data.other||'',
      new Date().toLocaleDateString('en-US')
    ]);

    // Parse "Category: Role; Category: Role2; Category2: Role3" into grouped sections
    function formatServeAreas(raw) {
      if (!raw) return '<p style="color:#aaa;font-style:italic;">None selected</p>';
      const grouped = {};
      raw.split(';').forEach(item => {
        const parts = item.trim().split(':');
        if (parts.length < 2) return;
        const cat = parts[0].trim();
        const role = parts.slice(1).join(':').trim();
        if (!grouped[cat]) grouped[cat] = [];
        grouped[cat].push(role);
      });
      return Object.entries(grouped).map(([cat, roles]) => `
        <div style="margin-bottom:12px;">
          <p style="font-family:Arial,sans-serif;font-size:0.75rem;letter-spacing:1px;text-transform:uppercase;color:#888;margin-bottom:4px;">${cat}</p>
          <p style="font-family:Georgia,serif;font-size:0.95rem;color:#1c1c1c;margin:0;">${roles.join(', ')}</p>
        </div>`).join('');
    }

    function row(label, value, italic) {
      return `<tr>
        <td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:0.75rem;color:#888;width:140px;font-family:Arial;letter-spacing:0.5px;text-transform:uppercase;vertical-align:top;">${label}</td>
        <td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:0.95rem;color:#1c1c1c;${italic?'font-style:italic;':''}">${value||'—'}</td>
      </tr>`;
    }

    try {
      MailApp.sendEmail({
        to: NOTIFY_EMAIL,
        subject: '🙌 New Volunteer — ' + (data.name || 'Someone'),
        htmlBody: `
        <div style="font-family:Georgia,serif;max-width:620px;margin:0 auto;background:#f5f5f5;padding:0;">

          <div style="background:#1c1c1c;padding:28px 32px;">
            <p style="font-family:Arial,sans-serif;font-size:0.65rem;letter-spacing:3px;text-transform:uppercase;color:rgba(255,255,255,0.4);margin:0 0 4px;">The Jesus Barn</p>
            <h1 style="font-family:Georgia,serif;font-size:1.5rem;color:#ffffff;margin:0;">New Volunteer Application</h1>
          </div>

          <div style="padding:28px 32px;background:#ffffff;border-bottom:3px solid #f5f5f5;">
            <p style="font-family:Arial,sans-serif;font-size:0.7rem;letter-spacing:2px;text-transform:uppercase;color:#888;margin:0 0 16px;">Contact</p>
            <table style="width:100%;border-collapse:collapse;">
              ${row('Name', data.name)}
              ${row('Phone', data.phone)}
              ${row('Email', `<a href="mailto:${data.email}" style="color:#1c1c1c;">${data.email}</a>`)}
              ${data.address ? row('Address', [data.address, data.city, data.zip].filter(Boolean).join(', ')) : ''}
              ${row('Contact Pref.', data.contactPref)}
              ${data.bestTime ? row('Best Time', data.bestTime) : ''}
            </table>
          </div>

          <div style="padding:28px 32px;background:#ffffff;margin-top:8px;border-bottom:3px solid #f5f5f5;">
            <p style="font-family:Arial,sans-serif;font-size:0.7rem;letter-spacing:2px;text-transform:uppercase;color:#888;margin:0 0 16px;">Their Story</p>
            <table style="width:100%;border-collapse:collapse;">
              ${data.story ? row('Jesus Story', data.story) : ''}
              ${data.church ? row('Church', data.church) : ''}
              ${data.scripture ? row('Fav. Scripture', data.scripture) : ''}
              ${data.why ? row('Why Volunteer', data.why) : ''}
            </table>
          </div>

          <div style="padding:28px 32px;background:#ffffff;margin-top:8px;border-bottom:3px solid #f5f5f5;">
            <p style="font-family:Arial,sans-serif;font-size:0.7rem;letter-spacing:2px;text-transform:uppercase;color:#888;margin:0 0 16px;">Where They Want to Serve</p>
            ${formatServeAreas(data.serveAreas)}
          </div>

          ${(data.ideas || data.concerns || data.prayer) ? `
          <div style="padding:28px 32px;background:#ffffff;margin-top:8px;">
            <p style="font-family:Arial,sans-serif;font-size:0.7rem;letter-spacing:2px;text-transform:uppercase;color:#888;margin:0 0 16px;">Ideas, Concerns &amp; Prayer</p>
            <table style="width:100%;border-collapse:collapse;">
              ${data.ideas ? row('Ideas', data.ideas) : ''}
              ${data.concerns ? row('Concerns', data.concerns) : ''}
              ${data.prayer ? row('Prayer Request', data.prayer, true) : ''}
            </table>
          </div>` : ''}

          <div style="padding:20px 32px;background:#f5f5f5;">
            <p style="font-family:Arial,sans-serif;font-size:0.75rem;color:#aaa;margin:0;">Type <strong style="color:#888;">jbadmin</strong> at thejesusbarn.org to view all submissions in the Volunteers tab.</p>
          </div>

        </div>`
      });
    } catch(mailErr) { console.log('Volunteer mail error: ' + mailErr.toString()); }
    return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
  }

  // ── FUNDING ──
  if (data.sheet === 'funding') {
    const sheet = ss.getSheetByName('funding');
    const rows = sheet.getDataRange().getValues();
    rows.forEach((row, i) => {
      if (row[0] === 'goal')         sheet.getRange(i+1, 2).setValue(data.goal);
      if (row[0] === 'raised')       sheet.getRange(i+1, 2).setValue(data.raised);
      if (row[0] === 'contributors') sheet.getRange(i+1, 2).setValue(data.contributors);
    });
  }

  // ── NEEDS ──
  if (data.sheet === 'needs') {
    const sheet = ss.getSheetByName('needs');
    sheet.clearContents();
    sheet.getRange(1, 1).setValue('item');
    sheet.getRange(1, 2).setValue('status');
    data.needs.forEach((need, i) => {
      sheet.getRange(i+2, 1).setValue(need.item);
      sheet.getRange(i+2, 2).setValue(need.status);
    });
  }

  // ── WALL SUBMIT ──
  if (data.sheet === 'wall-submit') {
    const sheet = ss.getSheetByName('wall');
    const lastRow = Math.max(sheet.getLastRow(), 1);
    sheet.getRange(lastRow+1, 1).setValue(data.name);
    sheet.getRange(lastRow+1, 2).setValue(data.location);
    sheet.getRange(lastRow+1, 3).setValue(data.message);
    sheet.getRange(lastRow+1, 4).setValue('pending');

    MailApp.sendEmail({
      to: NOTIFY_EMAIL,
      subject: '💬 New Community Wall Submission — ' + data.name,
      htmlBody: `
        <div style="font-family:Georgia,serif;max-width:600px;margin:0 auto;padding:32px;background:#f5f5f5;">
          <h2 style="font-size:1.4rem;color:#1c1c1c;margin-bottom:4px;">New Wall Submission</h2>
          <p style="font-size:0.85rem;color:#888;margin-bottom:28px;font-style:italic;">Pending your approval — The Jesus Barn Community Wall</p>
          <table style="width:100%;border-collapse:collapse;">
            <tr><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;width:120px;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Name</td><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;">${data.name}</td></tr>
            <tr><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">From</td><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;">${data.location || '—'}</td></tr>
            <tr><td style="padding:10px 0;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;vertical-align:top;padding-top:14px;">Message</td><td style="padding:10px 0;padding-top:14px;font-size:1rem;color:#1c1c1c;font-style:italic;">"${data.message}"</td></tr>
          </table>
          <p style="margin-top:28px;font-size:0.85rem;color:#555;font-family:Arial,sans-serif;">Visit <a href="https://www.thejesusbarn.org">thejesusbarn.org</a> and type <strong>jbadmin</strong> to approve or delete this submission.</p>
          <p style="margin-top:16px;font-size:0.75rem;color:#aaa;font-family:Arial,sans-serif;">Sent from The Jesus Barn website</p>
        </div>
      `
    });
  }

  // ── WALL UPDATE ──
  if (data.sheet === 'wall-update') {
    const sheet = ss.getSheetByName('wall');
    const rows = sheet.getDataRange().getValues();
    rows.forEach((row, i) => {
      if (i > 0 && row[0] === data.name && row[2] === data.message) {
        sheet.getRange(i+1, 4).setValue(data.status);
      }
    });
  }

  // ── WALL DELETE ──
  if (data.sheet === 'wall-delete') {
    const sheet = ss.getSheetByName('wall');
    const rows = sheet.getDataRange().getValues();
    for (let i = rows.length - 1; i >= 1; i--) {
      if (rows[i][0] === data.name && rows[i][2] === data.message) {
        sheet.deleteRow(i+1);
        break;
      }
    }
  }

  if (data.action === 'needs-wall') {
    const sheet = ss.getSheetByName('needswall');
    sheet.appendRow([
      data.firstName || data.name,   // col A: first name (shown publicly)
      data.description || '',         // col B: description (shown publicly)
      data.situation || '',           // col C: situation
      data.prayer || '',              // col D: prayer
      'pending',                      // col E: status
      data.submitter || '',           // col F: submitter full name
      data.submitterPhone || '',      // col G: submitter phone
      data.submitterEmail || '',      // col H: submitter email
      data.lastName || '',            // col I: their last name (admin only)
      data.theirPhone || '',          // col J: their phone (admin only)
      data.theirEmail || ''           // col K: their email (admin only)
    ]);

    try { MailApp.sendEmail({
      to: NOTIFY_EMAIL,
      subject: '🙏 New Needs Wall Nomination — ' + (data.firstName || 'Someone'),
      htmlBody: `
        <div style="font-family:Georgia,serif;max-width:600px;margin:0 auto;padding:32px;background:#f5f5f5;">
          <h2 style="font-size:1.4rem;color:#1c1c1c;margin-bottom:4px;">New Needs Wall Nomination</h2>
          <p style="font-size:0.85rem;color:#888;margin-bottom:28px;font-style:italic;">Pending your approval — The Jesus Barn</p>
          <table style="width:100%;border-collapse:collapse;">
            <tr><td colspan="2" style="padding:8px 0;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;border-bottom:2px solid #e8e8e8;margin-bottom:8px;"><strong>Submitted By</strong></td></tr>
            <tr><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;width:140px;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Name</td><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;">${data.submitter || '—'}</td></tr>
            <tr><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Phone</td><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;">${data.submitterPhone || '—'}</td></tr>
            <tr><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Email</td><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;">${data.submitterEmail || '—'}</td></tr>
            <tr><td colspan="2" style="padding:16px 0 8px;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;border-bottom:2px solid #e8e8e8;"><strong>Person in Need</strong></td></tr>
            <tr><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Full Name</td><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;">${(data.firstName || '') + ' ' + (data.lastName || '')}</td></tr>
            <tr><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Phone</td><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;">${data.theirPhone || '—'}</td></tr>
            <tr><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Email</td><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;">${data.theirEmail || '—'}</td></tr>
            <tr><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Description</td><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;">${data.description || '—'}</td></tr>
            <tr><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;vertical-align:top;padding-top:14px;">Situation</td><td style="padding:8px 0;border-bottom:1px solid #e8e8e8;padding-top:14px;font-size:1rem;color:#1c1c1c;">${data.situation || '—'}</td></tr>
            <tr><td style="padding:8px 0;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;vertical-align:top;padding-top:14px;">Prayer</td><td style="padding:8px 0;padding-top:14px;font-size:1rem;color:#1c1c1c;font-style:italic;">"${data.prayer || '—'}"</td></tr>
          </table>
          <p style="margin-top:28px;font-size:0.85rem;color:#555;font-family:Arial,sans-serif;">Visit <a href="https://www.thejesusbarn.org">thejesusbarn.org</a> and type <strong>jbadmin</strong> → Needs Wall tab to approve or delete.</p>
        </div>
      `
    }); } catch(mailErr) { console.log('Mail error: ' + mailErr.toString()); }

    return ContentService.createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // ── NEEDS WALL UPDATE (approve) ──
  if (data.action === 'needs-wall-update') {
    const sheet = ss.getSheetByName('needswall');
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0] === data.name || rows[i][1] === data.description) {
        sheet.getRange(i + 1, 5).setValue(data.status);
        break;
      }
    }
    return ContentService.createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // ── NEEDS WALL DELETE ──
  if (data.action === 'needs-wall-delete') {
    const sheet = ss.getSheetByName('needswall');
    const rows = sheet.getDataRange().getValues();
    for (let i = rows.length - 1; i >= 1; i--) {
      if (rows[i][0] === data.name || rows[i][1] === data.description) {
        sheet.deleteRow(i + 1);
        break;
      }
    }
    return ContentService.createTextOutput(JSON.stringify({ ok: true }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  // ── SIGNUP ──
  if (data.sheet === 'signup') {
    const sheet = ss.getSheetByName('signups');
    const lastRow = Math.max(sheet.getLastRow(), 1);
    sheet.getRange(lastRow+1, 1).setValue(data.name);
    sheet.getRange(lastRow+1, 2).setValue(data.email);
    sheet.getRange(lastRow+1, 3).setValue(data.phone);
    sheet.getRange(lastRow+1, 4).setValue(data.role);
    sheet.getRange(lastRow+1, 5).setValue(data.message);
    sheet.getRange(lastRow+1, 6).setValue(new Date().toLocaleString());

    MailApp.sendEmail({
      to: NOTIFY_EMAIL,
      subject: '🌱 New Signup — ' + data.role,
      htmlBody: `
        <div style="font-family:Georgia,serif;max-width:600px;margin:0 auto;padding:32px;background:#f5f5f5;">
          <h2 style="font-size:1.4rem;color:#1c1c1c;margin-bottom:4px;">New Partner Signup</h2>
          <p style="font-size:0.85rem;color:#888;margin-bottom:28px;font-style:italic;">The Jesus Barn · Piedmont, Oklahoma</p>
          <table style="width:100%;border-collapse:collapse;">
            <tr><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;width:120px;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Name</td><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;">${data.name}</td></tr>
            <tr><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Role</td><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;font-weight:bold;">${data.role}</td></tr>
            <tr><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Email</td><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;"><a href="mailto:${data.email}" style="color:#1c1c1c;">${data.email}</a></td></tr>
            <tr><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Phone</td><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;">${data.phone || '—'}</td></tr>
            <tr><td style="padding:10px 0;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;vertical-align:top;padding-top:14px;">Message</td><td style="padding:10px 0;padding-top:14px;font-size:1rem;color:#1c1c1c;font-style:italic;">${data.message || '—'}</td></tr>
          </table>
          <p style="margin-top:32px;font-size:0.75rem;color:#aaa;font-family:Arial,sans-serif;">Sent from The Jesus Barn website · <a href="https://www.thejesusbarn.org" style="color:#aaa;">thejesusbarn.org</a></p>
        </div>
      `
    });
  }

  // ── CONTACT ──
  if (data.sheet === 'contact') {
    const sheet = ss.getSheetByName('contact');
    const lastRow = Math.max(sheet.getLastRow(), 1);
    sheet.getRange(lastRow+1, 1).setValue(data.name);
    sheet.getRange(lastRow+1, 2).setValue(data.email);
    sheet.getRange(lastRow+1, 3).setValue(data.message);
    sheet.getRange(lastRow+1, 4).setValue(new Date().toLocaleString());

    MailApp.sendEmail({
      to: NOTIFY_EMAIL,
      subject: '✉️ New Message — ' + data.name,
      htmlBody: `
        <div style="font-family:Georgia,serif;max-width:600px;margin:0 auto;padding:32px;background:#f5f5f5;">
          <h2 style="font-size:1.4rem;color:#1c1c1c;margin-bottom:4px;">New Contact Message</h2>
          <p style="font-size:0.85rem;color:#888;margin-bottom:28px;font-style:italic;">The Jesus Barn · Piedmont, Oklahoma</p>
          <table style="width:100%;border-collapse:collapse;">
            <tr><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;width:120px;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Name</td><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;">${data.name}</td></tr>
            <tr><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;">Email</td><td style="padding:10px 0;border-bottom:1px solid #e8e8e8;font-size:1rem;color:#1c1c1c;"><a href="mailto:${data.email}" style="color:#1c1c1c;">${data.email}</a></td></tr>
            <tr><td style="padding:10px 0;font-size:0.8rem;color:#888;font-family:Arial,sans-serif;letter-spacing:1px;text-transform:uppercase;vertical-align:top;padding-top:14px;">Message</td><td style="padding:10px 0;padding-top:14px;font-size:1rem;color:#1c1c1c;">${data.message}</td></tr>
          </table>
          <p style="margin-top:32px;font-size:0.75rem;color:#aaa;font-family:Arial,sans-serif;">Sent from The Jesus Barn website · <a href="https://www.thejesusbarn.org" style="color:#aaa;">thejesusbarn.org</a></p>
        </div>
      `
    });
  }

  // ── ANNOUNCEMENT ──
  if (data.sheet === 'announcement') {
    const sheet = ss.getSheetByName('announcement');
    const rows = sheet.getDataRange().getValues();
    rows.forEach((row, i) => {
      if (row[0] === 'text')        sheet.getRange(i+1, 2).setValue(data.text || '');
      if (row[0] === 'active')      sheet.getRange(i+1, 2).setValue(data.active);
      if (row[0] === 'linkLabel')   sheet.getRange(i+1, 2).setValue(data.linkLabel || '');
      if (row[0] === 'linkTarget')  sheet.getRange(i+1, 2).setValue(data.linkTarget || '');
    });
  }

  return ContentService.createTextOutput(JSON.stringify({ success: true }))
    .setMimeType(ContentService.MimeType.JSON);
  } catch(err) {
    console.log('doPost error: ' + err.toString());
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: err.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}


/* ═══════════════════════════════════════════════════════════════════
 * VOLUNTEERS — admin panel's Volunteers tab (read-only, key-checked)
 * ═══════════════════════════════════════════════════════════════════ */
function volunteersRoute(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return null; }
  if (!body || body.action !== 'vol-list') return null;
  var out;
  try {
    var key = PropertiesService.getScriptProperties().getProperty('INVENTORY_KEY');
    if (!key || body.key !== key) out = { error: 'Not authorized' };
    else {
      var ss = SpreadsheetApp.getActiveSpreadsheet();
      out = { volunteers: volRows_(ss.getSheetByName('volunteers')), legacy: volLegacy_(ss.getSheetByName('signups')) };
    }
  } catch (err) { out = { error: String(err && err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// Each row becomes an object keyed by its header (e.g. name, phone, serveAreas), newest first.
function volRows_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  var vals = sheet.getDataRange().getDisplayValues();
  var head = vals[0].map(function (h) { return String(h).trim(); });
  return vals.slice(1).filter(function (r) { return r.join('').trim(); }).map(function (r) {
    var o = {};
    head.forEach(function (h, i) { if (h) o[h] = r[i]; });
    return o;
  }).reverse();
}

// Old homepage "Get Involved" form: name, email, phone, role, message, date (by position).
function volLegacy_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getDataRange().getDisplayValues().slice(1).filter(function (r) { return r[0]; }).map(function (r) {
    return { name: r[0], email: r[1], phone: r[2], role: r[3], message: r[4], date: r[5] };
  }).reverse();
}


/* ═══════════════════════════════════════════════════════════════════
 * INVENTORY — used by inventory.thejesusbarn.org
 * Needs Script Property INVENTORY_KEY (Project Settings → Script Properties),
 * matching INVENTORY_KEY in Vercel. Creates "Inventory" and "Inventory Log"
 * tabs on first use. Items can also be typed straight into the Inventory tab
 * (leave ID blank) — they get an ID next time the page loads.
 * ═══════════════════════════════════════════════════════════════════ */

var INV_TAB = 'Inventory';
var LOG_TAB = 'Inventory Log';
var INV_HEAD = ['ID', 'Item', 'Category', 'Qty', 'Location', 'Notes', 'Added'];
var LOG_HEAD = ['ID', 'Item ID', 'Item', 'Date', 'Used By', 'What For', 'Logged'];
var INV_TZ = 'America/Chicago';

function inventoryRoute(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return null; }
  if (!body || typeof body.action !== 'string' || body.action.indexOf('inv-') !== 0) return null;
  var out;
  try { out = invHandle_(body); } catch (err) { out = { error: String(err && err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function invHandle_(b) {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('INVENTORY_KEY');
  if (!key || b.key !== key) return { error: 'Not authorized' };

  var sheetId = props.getProperty('INVENTORY_SHEET_ID');
  var ss = sheetId ? SpreadsheetApp.openById(sheetId) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) return { error: 'No spreadsheet found. Set INVENTORY_SHEET_ID in Script Properties.' };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var inv = invTab_(ss, INV_TAB, INV_HEAD);
    var log = invTab_(ss, LOG_TAB, LOG_HEAD);

    if (b.action === 'inv-save') invSave_(inv, log, b.item || {});
    else if (b.action === 'inv-bulk') invBulk_(inv, b.items);
    else if (b.action === 'inv-delete') invDelete_(inv, log, String(b.id || ''));
    else if (b.action === 'inv-use') invUse_(inv, log, b.use || {});
    else if (b.action === 'inv-unuse') invRemoveRows_(log, function (r) { return r[0] === String(b.id || ''); });
    else if (b.action !== 'inv-list') return { error: 'Unknown action' };

    return invList_(inv, log);
  } finally {
    lock.releaseLock();
  }
}

/* ── helpers ── */

function invTab_(ss, name, head) {
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange(1, 1, sh.getMaxRows(), head.length).setNumberFormat('@'); // plain text: no date surprises
  }
  return sh;
}

function invRows_(sh, width) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  return sh.getRange(2, 1, n, width).getDisplayValues();
}

function invClean_(v, max) {
  var s = String(v == null ? '' : v).trim().slice(0, max || 300);
  return /^[=+\-@]/.test(s) ? "'" + s : s; // never let text become a formula
}

function invNow_() { return Utilities.formatDate(new Date(), INV_TZ, 'yyyy-MM-dd HH:mm'); }
function invId_() { return Utilities.getUuid().replace(/-/g, '').slice(0, 10); }

function invRemoveRows_(sh, match) {
  var rows = invRows_(sh, sh.getLastColumn() || 1);
  for (var i = rows.length - 1; i >= 0; i--) if (match(rows[i])) sh.deleteRow(i + 2);
}

/* ── actions ── */

function invList_(inv, log) {
  var rows = invRows_(inv, INV_HEAD.length);
  var items = [];
  rows.forEach(function (r, i) {
    if (!r[1]) return;
    if (!r[0]) { r[0] = invId_(); inv.getRange(i + 2, 1).setNumberFormat('@').setValue(r[0]); } // hand-typed rows
    items.push({ id: r[0], name: r[1], category: r[2], qty: r[3], location: r[4], notes: r[5], added: r[6] });
  });
  var uses = invRows_(log, LOG_HEAD.length).filter(function (r) { return r[0] && r[1]; }).map(function (r) {
    return { id: r[0], itemId: r[1], date: r[3], by: r[4], note: r[5], logged: r[6] };
  });
  return { items: items, log: uses };
}

function invSave_(inv, log, it) {
  var name = invClean_(it.name, 120);
  if (!name) throw new Error('Please give the item a name.');
  var vals = [name, invClean_(it.category, 60), invClean_(it.qty, 12) || '1', invClean_(it.location, 120), invClean_(it.notes, 500)];
  var rows = invRows_(inv, INV_HEAD.length);
  var id = String(it.id || '');
  for (var i = 0; i < rows.length; i++) {
    if (id && rows[i][0] === id) {
      inv.getRange(i + 2, 2, 1, 5).setNumberFormat('@').setValues([vals]);
      // keep the item name on the log rows current, so the sheet reads well
      var lrows = invRows_(log, LOG_HEAD.length);
      lrows.forEach(function (r, j) { if (r[1] === id && r[2] !== name) log.getRange(j + 2, 3).setValue(name); });
      return;
    }
  }
  var row = [invId_()].concat(vals).concat([invNow_()]);
  inv.getRange(inv.getLastRow() + 1, 1, 1, row.length).setNumberFormat('@').setValues([row]);
}

function invBulk_(inv, list) {
  if (!Array.isArray(list) || !list.length) throw new Error('Nothing to add.');
  var have = {};
  invRows_(inv, INV_HEAD.length).forEach(function (r) { have[String(r[1]).trim().toLowerCase()] = true; });
  var now = invNow_(), rows = [];
  list.slice(0, 300).forEach(function (it) {
    var name = invClean_(it && it.name, 120), k = name.replace(/^'/, '').toLowerCase();
    if (!name || have[k]) return; // skip blanks and items already on the list
    have[k] = true;
    rows.push([invId_(), name, invClean_(it.category, 60), invClean_(it.qty, 12) || '1', invClean_(it.location, 120), invClean_(it.notes, 500), now]);
  });
  if (rows.length) inv.getRange(inv.getLastRow() + 1, 1, rows.length, INV_HEAD.length).setNumberFormat('@').setValues(rows);
}

function invDelete_(inv, log, id) {
  if (!id) throw new Error('Missing item.');
  invRemoveRows_(inv, function (r) { return r[0] === id; });
  invRemoveRows_(log, function (r) { return r[1] === id; });
}

function invUse_(inv, log, u) {
  var itemId = String(u.itemId || '');
  var item = invRows_(inv, INV_HEAD.length).filter(function (r) { return r[0] === itemId; })[0];
  if (!item) throw new Error('That item no longer exists.');
  var date = /^\d{4}-\d{2}-\d{2}$/.test(u.date || '') ? u.date : Utilities.formatDate(new Date(), INV_TZ, 'yyyy-MM-dd');
  var row = [invId_(), itemId, item[1], date, invClean_(u.by, 80), invClean_(u.note, 200), invNow_()];
  log.getRange(log.getLastRow() + 1, 1, 1, row.length).setNumberFormat('@').setValues([row]);
}
