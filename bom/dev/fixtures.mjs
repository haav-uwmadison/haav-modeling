// Made-up plans for local development and tests. Names, steps and dates are invented; dates are placed relative to
// "today" so there is always something done, in progress, late, blocked and still to come.

const NAMES = ["Person A", "Person B", "Person C", "Person D", "Person E"];
const PHASES = ["Enclosure work", "Drive train", "Cell pack", "Airflow", "Controls and lamps",
  "Finishing", "Cabling", "Electronics bench", "Software bring-up", "Mounting hardware", "Safety gear", "Rehearsal", "Field trials", "Tuning"];
const VERBS = ["Cut", "Sand", "Drill", "Mount", "Fit", "Test", "Wire", "Print", "Bond", "Check", "Label", "Seal", "Trim", "Mark"];
const THINGS = ["frame", "bracket", "panel", "clamp", "tray", "plate", "duct", "hatch", "rail", "cover", "filter", "valve", "gasket", "sensor"];
const WORK_MILESTONES = ["Scope agreed", "Check-in", "Quotes in", "Frame done", "Trial fit", "First trial", "Speed test", "Report due"];

const rng = (seed) => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
const plus = (iso, days) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

/** `phases` x `steps` made-up steps plus a Milestones group; the default (5 phases of ~6.6 steps) is 47 items with 8 milestones. */
/** Made-up links to dev/fake-bom.mjs's parts, on a few steps, so the process page has readiness signs to show. */
const link = (id, name) => ({ id, name });
const PARTS = {
  cloth: link("1.1.1", "Fiberglass cloth"), resin: link("1.1.2", "Epoxy resin"), foam: link("1.1.3", "Core foam"), battery: link("1.2.1", "Battery pack"),
  motor: link("1.2.2", "Motor"), harness: link("1.2.3", "Wiring harness"), blade: link("1.3.1", "Rudder blade"), tiller: link("1.3.2", "Tiller arm"), steering: link("1.3", "Steering"),
};
const PART_SETS = [[PARTS.cloth, PARTS.resin, PARTS.foam], [PARTS.motor, PARTS.battery], [PARTS.harness, PARTS.tiller], [PARTS.blade, PARTS.steering], [PARTS.foam]];

export function makeFixture({ today = new Date().toISOString().slice(0, 10), phases = 5, steps = [8, 7, 6, 6, 6] } = {}) {
  const rand = rng(7), pick = (list) => list[Math.floor(rand() * list.length)];
  const items = [{ id: "0", name: "Milestones", owner: "", start: "", end: "", dependsOn: [], status: "", notes: "", kind: "step", locked: false }];
  WORK_MILESTONES.forEach((name, n) => {
    const on = plus(today, -24 + n * 14);
    items.push({ id: `0.${n + 1}`, name, owner: "", start: on, end: on, dependsOn: [], status: on < today ? "Done" : "Not started", notes: "", kind: "milestone", locked: n % 2 === 0 });
  });
  for (let p = 0; p < phases; p++) {
    items.push({ id: String(p + 1), name: PHASES[p % PHASES.length] + (p >= PHASES.length ? ` ${Math.floor(p / PHASES.length) + 1}` : ""), owner: "", start: "", end: "", dependsOn: [], status: "", notes: "", kind: "step", locked: false });
    let cursor = plus(today, -26 + p * 9), prev = "";
    const count = Array.isArray(steps) ? steps[p % steps.length] : steps;
    for (let s = 0; s < count; s++) {
      const id = `${p + 1}.${s + 1}`;
      const days = 1 + Math.floor(rand() * 5);
      const unscheduled = (p * 7 + s) % 23 === 22;
      const start = cursor, end = plus(cursor, days - 1);
      cursor = plus(cursor, Math.max(1, days - 1 + Math.floor(rand() * 3)));
      let status = "Not started";
      if (end < today) status = (p + s) % 9 === 4 ? "In progress" : "Done";  // an occasional step that overran
      else if (start <= today) status = (p + s) % 5 === 2 ? "Blocked" : "In progress";
      const owner = (p + s) % 6 === 5 ? "" : (p + s) % 7 === 3 ? `${NAMES[s % 5]}, ${NAMES[(s + 2) % 5]}` : NAMES[(p + s) % 5];
      items.push({
        id, name: `${pick(VERBS)} ${pick(THINGS)}${s % 4 === 3 ? " (long descriptive name that needs most of the column to read in full)" : ""}`,
        owner, start: unscheduled ? "" : start, end: unscheduled ? "" : end, dependsOn: prev ? [prev] : [], status,
        notes: s % 5 === 1 ? "Waiting on the supplier" : "", kind: "step", locked: false, parts: (p + s) % 3 === 1 ? PART_SETS[(p + s) % PART_SETS.length] : [] });
      prev = id;
    }
  }
  return items;
}
export const FIXTURES = { plan: () => makeFixture(), long: () => makeFixture({ phases: 14, steps: 14 }) };
