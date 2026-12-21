/**
 * Writes edits from the BOM site into the team's MBOM sheet (named by the SHEET_ID script property).
 *
 * Keep this as its own project at script.google.com, not inside the sheet: anyone who can
 * edit the sheet could read a script stored in it. Setup steps are in bom/README.md.
 */
var TAB = 'MBOM';
// The only columns ever written. The rest of the tab is formulas.
var COLUMNS = {
  id: 'Item ID', name: 'Description', type: 'Type', onBoat: 'On boat', qtyPer: 'Qty per parent',
  uom: 'UoM', unitWt: 'Unit wt (lb)', wtBasis: 'Wt basis', unitCost: 'Unit cost ($)',
  supplier: 'Supplier', partNumber: 'Part no.', link: 'Link', status: 'Status'
};
var NUMBERS = ['qtyPer', 'unitWt', 'unitCost'];
var PLAIN_TEXT = ['name', 'uom', 'supplier', 'partNumber'];  // "007" must stay "007"
var CHANGED = 'This item changed in the sheet since the page loaded it. Reload and try again.';

function doPost(e) {
  try {
    var request = JSON.parse(e.postData.contents);
    var secret = PropertiesService.getScriptProperties().getProperty('BOM_SECRET');
    if (!secret || request.secret !== secret) return reply({ ok: false, error: 'The website is not allowed to write: check BOM_SECRET' });
    var tab = openTab();
    if (request.action === 'check') return reply({ ok: true });
    var actions = { create: create, update: update, delete: remove };
    if (!actions.hasOwnProperty(request.action)) throw new Error('Unknown action');
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var id = actions[request.action](openTab(), request);
      SpreadsheetApp.flush();
      return reply({ ok: true, id: id });
    } finally {
      lock.releaseLock();
    }
  } catch (error) {
    return reply({ ok: false, error: String(error.message || error) });
  }
}

/** Run once from the editor to grant access and confirm the sheet can be read. */
function test() {
  Logger.log(readRows(openTab()).length + ' items found');
}

function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function openTab() {
  var sheet = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID')).getSheetByName(TAB);
  if (!sheet) throw new Error('The ' + TAB + ' tab is missing');
  var top = sheet.getRange(1, 1, 15, sheet.getLastColumn()).getDisplayValues();
  for (var r = 0; r < top.length; r++) {
    var headings = top[r].map(function (h) { return h.trim(); });
    if (headings.indexOf(COLUMNS.id) < 0) continue;
    var col = {};
    for (var key in COLUMNS) {
      var index = headings.indexOf(COLUMNS[key]);
      if (index < 0) throw new Error('Column not found: ' + COLUMNS[key]);
      col[key] = index + 1;
    }
    return { sheet: sheet, col: col, first: r + 2 };
  }
  throw new Error('MBOM heading row not found');
}

function readRows(tab) {
  var count = tab.sheet.getLastRow() - tab.first + 1;
  if (count < 1) return [];
  var ids = tab.sheet.getRange(tab.first, tab.col.id, count, 1).getDisplayValues();
  var names = tab.sheet.getRange(tab.first, tab.col.name, count, 1).getDisplayValues();
  return ids.map(function (v, i) { return { row: tab.first + i, id: v[0].trim(), name: names[i][0].trim() }; })
    .filter(function (item) { return item.id; });
}

function find(rows, id) {
  var matches = rows.filter(function (item) { return item.id === id; });
  if (!matches.length) throw new Error('Item ' + id + ' is no longer in the sheet. Reload the page.');
  if (matches.length > 1) throw new Error('Item ID ' + id + ' appears more than once. Fix that in the sheet first.');
  return matches[0];
}

function isUnder(item, id) {
  return item.id.indexOf(id + '.') === 0;
}

/** Checks a value and says how to store it, so nothing is written if any value is bad. */
function prepare(field, value, depth) {
  if (field === 'id' || !COLUMNS.hasOwnProperty(field)) throw new Error('That field cannot be edited: ' + field);
  if (field === 'onBoat') {
    if (typeof value !== 'boolean') throw new Error('On boat must be yes or no');
    return { value: value };
  }
  if (NUMBERS.indexOf(field) >= 0) {
    if (value === '' || value === null) return { clear: true };
    if (typeof value !== 'number' || !isFinite(value) || value < 0) throw new Error(COLUMNS[field] + ' must be a number, 0 or more');
    return { value: value };
  }
  var text = String(value === null || value === undefined ? '' : value).trim();
  if (text.length > (field === 'link' ? 2000 : 500)) throw new Error(COLUMNS[field] + ' is too long');
  if (field === 'name' && !text) throw new Error('Description is required');
  if (!text) return { clear: true };
  if (field === 'link') {
    if (!/^https?:\/\/[^\s"]+$/i.test(text)) throw new Error('Link must be a web address starting with http');
    return { formula: '=HYPERLINK("' + text + '","LINK")' };
  }
  if (field === 'name') text = '    '.repeat(depth) + text;  // the sheet shows the tree by indenting
  // A leading apostrophe stores typed text such as "=1+1" as text, never as a formula.
  return { value: /^\s*[=+\-@']/.test(text) ? "'" + text : text };
}

function write(tab, row, field, prepared) {
  var cell = tab.sheet.getRange(row, tab.col[field]);
  if (prepared.clear) return cell.clearContent();
  if (prepared.formula) return cell.setFormula(prepared.formula);
  if (PLAIN_TEXT.indexOf(field) >= 0) cell.setNumberFormat('@');
  cell.setValue(prepared.value);
}

function same(field, expected, actual) {
  var empty = function (v) { return v === '' || v === null || v === undefined; };
  if (NUMBERS.indexOf(field) >= 0) return empty(expected) ? empty(actual) : !empty(actual) && Number(actual) === Number(expected);
  if (field === 'onBoat') return (actual === true) === (expected === true);
  return String(empty(actual) ? '' : actual).trim() === String(empty(expected) ? '' : expected).trim();
}

function update(tab, request) {
  var item = find(readRows(tab), request.id);
  if (item.name !== request.expectName) throw new Error(CHANGED);
  var fields = Object.keys(request.changes || {});
  var prepared = fields.map(function (field) { return prepare(field, request.changes[field], item.id.split('.').length - 1); });
  fields.forEach(function (field) {
    // A link cell only shows "LINK", so there is no old address to compare.
    if (field !== 'link' && !same(field, request.expect[field], tab.sheet.getRange(item.row, tab.col[field]).getValue())) throw new Error(CHANGED);
  });
  fields.forEach(function (field, i) { write(tab, item.row, field, prepared[i]); });
  return item.id;
}

function create(tab, request) {
  var rows = readRows(tab);
  var parent = find(rows, request.parentId);
  var below = rows.filter(function (item) { return isUnder(item, parent.id); });
  var depth = parent.id.split('.').length;
  var next = below.reduce(function (max, item) {
    var path = item.id.split('.');
    return path.length === depth + 1 ? Math.max(max, Number(path[depth]) || 0) : max;
  }, 0) + 1;
  var id = parent.id + '.' + next;

  var values = { onBoat: tab.sheet.getRange(parent.row, tab.col.onBoat).getValue() === true, qtyPer: 1, name: '' };
  for (var key in request.values) values[key] = request.values[key];
  var fields = Object.keys(values);
  var prepared = fields.map(function (field) { return prepare(field, values[field], depth); });

  var after = below.reduce(function (max, item) { return Math.max(max, item.row); }, parent.row);
  tab.sheet.insertRowsAfter(after, 1);
  var row = after + 1;
  try {
    var width = tab.sheet.getLastColumn();
    var source = tab.sheet.getRange(after, 1, 1, width), target = tab.sheet.getRange(row, 1, 1, width);
    source.copyTo(target, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    source.copyTo(target, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
    var idCell = tab.sheet.getRange(row, tab.col.id);
    idCell.setNumberFormat('@');  // or "1.10" would become the number 1.1
    idCell.setValue(id);
    fields.forEach(function (field, i) { write(tab, row, field, prepared[i]); });
  } catch (error) {
    tab.sheet.deleteRows(row, 1);
    throw error;
  }
  return id;
}

function remove(tab, request) {
  var rows = readRows(tab);
  var item = find(rows, request.id);
  if (item.name !== request.expectName) throw new Error(CHANGED);
  // The sheet's formulas live in the first row, and top-level sections feed the Summary tab.
  if (item.id.indexOf('.') < 0 || item.row === tab.first) throw new Error('Top-level sections can only be deleted in the sheet');
  var doomed = rows.filter(function (other) { return other === item || isUnder(other, item.id); });
  if (doomed.length !== request.count) throw new Error(CHANGED);
  doomed.sort(function (a, b) { return b.row - a.row; }).forEach(function (other) { tab.sheet.deleteRows(other.row, 1); });
  return item.id;
}

