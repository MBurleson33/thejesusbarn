/***** THE JESUS BARN — VOLUNTEERS (admin panel) *****
 * Read-only list of volunteer signups for the admin panel's Volunteers tab.
 * Called only by the site's /api/volunteers route, which checks the admin login and sends
 * the same INVENTORY_KEY Script Property the inventory uses. Hook in doPost:
 *     var vol = volunteersRoute(e); if (vol) return vol;
 */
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
