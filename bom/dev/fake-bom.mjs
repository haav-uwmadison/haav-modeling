// A made-up bill of materials for local development and tests, shaped like the real /api/bom answer (api/bom.py).
// dev/server.mjs serves it at /api/bom and lets a test change it at /__bom (rename, change a status, delete, make it unreadable),
// so the process page's part statuses can be driven without a spreadsheet or Python. Every name here is invented.

const part = (id, name, type, status, extra = {}) => ({ id, name, type, status, onBoat: true, leaf: true, supplier: "Example supplier", partNumber: "", link: "", qty: 1, ...extra });
const assembly = (id, name) => ({ id, name, type: "Assembly", status: "", onBoat: true, leaf: false, supplier: "", partNumber: "", link: "", qty: 1 });

export const sampleItems = () => [
  assembly("1", "Sample boat"),
  assembly("1.1", "Hull"),
  part("1.1.1", "Fiberglass cloth", "Raw material", "Received"),
  part("1.1.2", "Epoxy resin", "Raw material", "Ordered"),
  part("1.1.3", "Core foam", "Raw material", "Not ordered"),
  assembly("1.2", "Power"),
  part("1.2.1", "Battery pack", "Purchased", "Ordered", { partNumber: "BP-12" }),
  part("1.2.2", "Motor", "Purchased", "Not ordered", { partNumber: "MT-9" }),
  part("1.2.3", "Wiring harness", "Purchased", "Received"),
  part("1.2.4", "Speed controller", "Purchased", ""),
  assembly("1.3", "Steering"),
  part("1.3.1", "Rudder blade", "Fabricated", "Fabricated"),
  part("1.3.2", "Tiller arm", "Purchased", "Received"),
];

let state = { items: sampleItems(), unreadable: false, stamp: 0 };

/** What GET /api/bom answers: [status, body]. */
export function bomAnswer() {
  if (state.unreadable) return [502, { error: "Could not read the spreadsheet" }];
  const items = state.items.map((i) => ({ ...i }));
  return [200, { syncedAt: new Date(Date.now() + state.stamp++).toISOString(), items, totals: { parts: items.filter((i) => i.leaf).length }, options: {} }];
}

/**
 * A test's change to the made-up sheet: { op: "reset" } | { op: "set", id, changes } | { op: "delete", id } |
 * { op: "renumber", id, to } | { op: "unreadable", on }.
 */
export function bomChange(request) {
  switch (request.op) {
    case "reset": state = { items: sampleItems(), unreadable: false, stamp: 0 }; break;
    case "set": state.items = state.items.map((i) => (i.id === request.id ? { ...i, ...request.changes } : i)); break;
    case "delete": state.items = state.items.filter((i) => i.id !== request.id && !i.id.startsWith(request.id + ".")); break;
    case "renumber": state.items = state.items.map((i) => (i.id === request.id ? { ...i, id: request.to } : i)); break;
    case "unreadable": state.unreadable = Boolean(request.on); break;
    default: throw new Error("Unknown change");
  }
}
