/***** THE JESUS BARN — ADMIN PANEL (wall, needs, announcement) *****
 * Called only by the site's /api/admin route, which checks the admin login and sends the
 * INVENTORY_KEY Script Property. The public script address can no longer approve, delete
 * or change anything, or read private nomination details. Hook in doPost:
 *     var adm = adminRoute(e); if (adm) return adm;
 *
 * Wall posts and BLESSing Fund nominations get an "id" column (wall: column E,
 * needswall: column L) the first time the admin panel loads them, so every action
 * hits exactly one row.
 */
var ADM_WALL = { tab: 'wall', idCol: 5, statusCol: 4, statuses: ['pending', 'approved', 'featured'] };
var ADM_NEEDS = { tab: 'needswall', idCol: 12, statusCol: 5, statuses: ['pending', 'approved', 'met'] };

function adminRoute(e) {
  var body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return null; }
  if (!body || typeof body.action !== 'string' || body.action.indexOf('adm-') !== 0) return null;
  var out;
  try { out = admHandle_(body); } catch (err) { out = { error: String(err && err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function admHandle_(b) {
  var key = PropertiesService.getScriptProperties().getProperty('INVENTORY_KEY');
  if (!key || b.key !== key) return { error: 'Not authorized' };
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    switch (b.action) {
      case 'adm-wall-list':     return { posts: admWallList_(ss) };
      case 'adm-wall-set':      admSetStatus_(ss, ADM_WALL, b.id, b.status); return { posts: admWallList_(ss) };
      case 'adm-wall-delete':   admDelete_(ss, ADM_WALL, b.id); return { posts: admWallList_(ss) };
      case 'adm-needs-list':    return { entries: admNeedsList_(ss) };
      case 'adm-needs-set':     admSetStatus_(ss, ADM_NEEDS, b.id, b.status); return { entries: admNeedsList_(ss) };
      case 'adm-needs-delete':  admDelete_(ss, ADM_NEEDS, b.id); return { entries: admNeedsList_(ss) };
      case 'adm-announce-save': admAnnounce_(ss, b.announcement || {}); return { ok: true };
    }
    return { error: 'Unknown action' };
  } finally {
    lock.releaseLock();
  }
}

/* Rows with an id; rows missing one get one now. Returns [{ row, id, v: [cells] }]. */
function admRows_(ss, cfg, hasContent) {
  var sh = ss.getSheetByName(cfg.tab);
  if (!sh || sh.getLastRow() < 1) return [];
  var width = Math.max(sh.getLastColumn(), cfg.idCol);
  if (!String(sh.getRange(1, cfg.idCol).getDisplayValue()).trim()) sh.getRange(1, cfg.idCol).setValue('id');
  if (sh.getLastRow() < 2) return [];
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, width).getDisplayValues();
  var out = [];
  vals.forEach(function (r, i) {
    if (!hasContent(r)) return;
    var id = String(r[cfg.idCol - 1] || '').trim();
    if (!id) { id = Utilities.getUuid().replace(/-/g, '').slice(0, 10); sh.getRange(i + 2, cfg.idCol).setValue(id); }
    out.push({ row: i + 2, id: id, v: r });
  });
  return out;
}

function admFind_(ss, cfg, id) {
  id = String(id || '');
  if (!id) throw new Error('Missing id.');
  var hit = admRows_(ss, cfg, function () { return true; }).filter(function (x) { return x.id === id; })[0];
  if (!hit) throw new Error('That entry was already removed. Refresh to see the latest.');
  return hit;
}

function admSetStatus_(ss, cfg, id, status) {
  if (cfg.statuses.indexOf(status) < 0) throw new Error('Unknown status.');
  var hit = admFind_(ss, cfg, id);
  ss.getSheetByName(cfg.tab).getRange(hit.row, cfg.statusCol).setValue(status);
}

function admDelete_(ss, cfg, id) {
  var hit = admFind_(ss, cfg, id);
  ss.getSheetByName(cfg.tab).deleteRow(hit.row);
}

function admWallList_(ss) {
  return admRows_(ss, ADM_WALL, function (r) { return r[0] || r[2]; }).map(function (x) {
    var r = x.v;
    return { id: x.id, name: r[0], location: r[1], message: r[2], status: r[3] || 'pending' };
  });
}

function admNeedsList_(ss) {
  return admRows_(ss, ADM_NEEDS, function (r) { return r[0] || r[1]; }).map(function (x) {
    var r = x.v;
    return {
      id: x.id, firstName: r[0], description: r[1], situation: r[2], prayer: r[3], status: r[4] || 'pending',
      submitter: r[5], submitterPhone: r[6], submitterEmail: r[7], lastName: r[8], theirPhone: r[9], theirEmail: r[10]
    };
  });
}

function admAnnounce_(ss, a) {
  var sheet = ss.getSheetByName('announcement');
  if (!sheet) throw new Error('No announcement tab.');
  var clean = function (v) { var s = String(v == null ? '' : v).slice(0, 500); return /^[=+\-@]/.test(s) ? "'" + s : s; };
  var rows = sheet.getDataRange().getValues();
  rows.forEach(function (row, i) {
    if (row[0] === 'text')       sheet.getRange(i + 1, 2).setValue(clean(a.text));
    if (row[0] === 'active')     sheet.getRange(i + 1, 2).setValue(a.active ? 'true' : 'false');
    if (row[0] === 'linkLabel')  sheet.getRange(i + 1, 2).setValue(clean(a.linkLabel));
    if (row[0] === 'linkTarget') sheet.getRange(i + 1, 2).setValue(clean(a.linkTarget));
  });
}

/* Public, read-only: approved and featured wall posts only (used by /wall). */
function wallPublic_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('wall');
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getDisplayValues()
    .filter(function (r) { return r[0] && r[2] && (r[3] === 'approved' || r[3] === 'featured'); })
    .map(function (r) { return { name: r[0], location: r[1], message: r[2], featured: r[3] === 'featured' }; });
}
