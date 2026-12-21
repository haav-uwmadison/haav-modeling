// A small in-memory stand-in for the Google services Code.gs uses.
import { readFileSync } from "node:fs";
import vm from "node:vm";

export const HEADINGS = ["Level", "Item ID", "Parent ID", "Description", "Type", "On boat", "Qty per parent", "UoM", "Qty per boat",
  "Unit wt (lb)", "Wt basis", "Own wt (lb)", "Rolled wt (lb)", "Unit cost ($)", "Own cost ($)", "Rolled cost ($)", "Supplier",
  "Part no.", "Link", "Status", "Children"];
const FORMULA_COLUMNS = ["Level", "Parent ID", "Qty per boat", "Own wt (lb)", "Rolled wt (lb)", "Own cost ($)", "Rolled cost ($)", "Children"];

const blank = () => HEADINGS.map(() => ({ v: "" }));
const record = (values) => HEADINGS.map((h) => ({ v: FORMULA_COLUMNS.includes(h) ? `formula:${h}` : values[h] ?? "" }));

export function fakeSheet(items, headings = HEADINGS, head = 5) {
  const blank = () => headings.map(() => ({ v: "" }));
  const record = (values) => headings.map((h) => ({ v: FORMULA_COLUMNS.includes(h) && headings === HEADINGS ? `formula:${h}` : values[h] ?? "" }));
  const rows = [...Array.from({ length: head - 1 }, blank), headings.map((v) => ({ v })), ...items.map(record)];
  const written = [];  // column headings that were written, to prove formula columns are left alone
  const range = (r, c, nr = 1, nc = 1) => {
    const cells = () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (rows[r - 1 + i] ?? blank())[c - 1 + j]));
    const set = (next) => { written.push(headings[c - 1]); rows[r - 1] ??= blank(); Object.assign(cells()[0][0], { f: undefined, ...next }); };
    return {
      getValues: () => cells().map((line) => line.map((x) => x.v)),
      getDisplayValues: () => cells().map((line) => line.map((x) => String(x.v))),
      getDisplayValue: () => String(cells()[0][0].v),
      getValue: () => cells()[0][0].v,
      setValues(grid) { grid.forEach((line, i) => line.forEach((v, j) => { (rows[r - 1 + i] ??= blank())[c - 1 + j].v = v; })); return this; },
      setFontWeight() { return this; }, setDataValidation() { return this; },
      setValue(v) {
        if (typeof v === "string" && v.startsWith("=")) return set({ v: "#EXECUTED", f: v });
        set({ v: typeof v === "string" && v.startsWith("'") ? v.slice(1) : v });
      },
      setFormula: (f) => set({ v: "LINK", f }),
      clearContent: () => set({ v: "" }),
      setNumberFormat() { return this; },
      copyTo: () => {},
    };
  };
  const idCol = headings.indexOf("Item ID") >= 0 ? headings.indexOf("Item ID") : 1;
  return {
    rows, written,
    getRange: range,
    getLastRow: () => rows.length,
    getLastColumn: () => headings.length,
    insertRowsAfter: (after) => rows.splice(after, 0, blank()),
    insertRowsBefore: (before) => rows.splice(before - 1, 0, blank()),
    deleteRows: (row, n) => rows.splice(row - 1, n),
    setFrozenRows() {},
    column: (heading) => rows.slice(head).map((line) => line[headings.indexOf(heading)].v),
    cell: (id, heading) => rows.slice(head).find((line) => line[idCol].v === id)[headings.indexOf(heading)],
  };
}

export function loadScript(sheet, secret = "s3cret") {
  const context = {
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => sheet }), flush: () => {}, CopyPasteType: {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => secret }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: { createTextOutput: (text) => ({ setMimeType: () => text }), MimeType: {} },
  };
  vm.createContext(context);
  vm.runInContext(readFileSync(new URL("../apps-script/Code.gs", import.meta.url), "utf8"), context);
  return (request) => JSON.parse(context.doPost({ postData: { contents: JSON.stringify({ secret, ...request }) } }));
}
