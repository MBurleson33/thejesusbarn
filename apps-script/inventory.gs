/***** THE JESUS BARN — INVENTORY *****
 * Paste this whole file into the existing Apps Script project as a new file (Inventory.gs).
 * Then add ONE line at the very top of your existing doPost(e):
 *
 *     function doPost(e) {
 *       var inv = inventoryRoute(e); if (inv) return inv;
 *       ...your existing code...
 *
 * Setup (Project Settings → Script Properties):
 *   INVENTORY_KEY       = the same long random value you put in Vercel's INVENTORY_KEY
 *   INVENTORY_SHEET_ID  = (only if this script is NOT attached to the spreadsheet) the sheet's ID
 *
 * Two tabs are created automatically on first use: "Inventory" and "Inventory Log".
 * You can also type or paste items straight into the Inventory tab (leave ID blank) —
 * they get an ID the next time the page loads.
 */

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
