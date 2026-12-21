export const money = (v) => (v == null ? "" : v.toLocaleString("en-US", { style: "currency", currency: "USD" }));
export const pounds = (v) => String(Math.round(v * 100) / 100);
export const when = (iso) => new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
export const sum = (list, key) => list.reduce((total, n) => total + (n[key] || 0), 0);
export const lineage = (n) => (n ? [...lineage(n.parent), n] : []);
export const subtree = (n) => [n, ...n.children.flatMap(subtree)];

/** The tree comes from the item IDs: 1.4.2 sits under 1.4, which sits under 1. */
export function buildTree(items) {
  const nodes = items.map((item) => ({ ...item, children: [], parent: null }));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const roots = [];
  for (const n of nodes) {
    const path = n.id.split(".");
    while (!n.parent && path.length > 1) {
      path.pop();
      n.parent = byId.get(path.join(".")) ?? null;
    }
    (n.parent ? n.parent.children : roots).push(n);
  }
  return { nodes, roots, byId };
}

/** A search or a section also matches everything beneath the item that matched. */
/** "Ann, Bo, Cy" -> ["Ann", "Bo", "Cy"]: the people named in an owner cell. */
export const people = (owner) => String(owner ?? "").split(",").map((o) => o.trim()).filter(Boolean);

export function filterTree(nodes, { q, section, status, missing, owner }, textOf = (x) => [x.id, x.name, x.type, x.supplier, x.partNumber].join(" ")) {
  const needle = q.trim().toLowerCase();
  const matched = new Set(nodes.filter((n) => {
    const path = lineage(n);
    return (!section || path.some((x) => x.id === section)) &&
      (!status || (n.leaf && (n.status || "-") === status)) &&
      (!owner || (n.leaf && people(n.owner).includes(owner))) &&
      (!missing || n.missingWt) &&
      (!needle || path.some((x) => textOf(x).toLowerCase().includes(needle)));
  }));
  // A search opens every branch so no match stays hidden.
  return { matched, visible: new Set([...matched].flatMap(lineage)), forcedOpen: needle !== "" || missing };
}

export async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(response.status);
  return response.json();
}

/** One edit, written to the spreadsheet. Throws with the script's explanation if it wasn't saved. */
export async function send(request, url = "/api/edit") {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(request) });
  const result = await response.json().catch(() => ({ error: `The server answered ${response.status}` }));
  if (!result.ok) throw new Error(result.error || "The change was not saved");
  return result;
}

/** A part's status choices follow how it's sourced: a made part goes through the shop, everything else is bought. */
const MADE = ["Not started", "In progress", "Fabricated"];
const BOUGHT = ["Not ordered", "Purchase from Makerspace", "Ordered", "Received"];
export const statusesFor = (type) => (type === "Fabricated" || type === "Assembly" ? MADE : BOUGHT);
