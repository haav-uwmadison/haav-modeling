// A made-up starting plan, in the BOM's shape: phases are items 1 to 5, steps are 1.1, 1.2 and so on.
// Every name, date and note here is invented, for local development and previews. Phase 1 has fixed dates; later
// dates are placeholders, one week per step group, until someone sets them on the page. Loaded once, when the
// table is empty (and never on the live site: see `mayStartFromSample` in plan.mjs).

const WEEK_ONE = "2027-09-20";  // a Monday: where the placeholder weeks start
const WEEK_TWO = "2027-09-27";  // the Monday after that

/** Extra names for the owner dropdowns, from the optional PLAN_PEOPLE variable (comma separated). Anyone already named in the plan is listed anyway. */
export const PEOPLE = (process.env.PLAN_PEOPLE ?? "").split(",").map((n) => n.trim()).filter(Boolean);

/** Group 0, Milestones: eight invented dates, one date each, locked so a drag can't move them by accident. */
const MILESTONES = [
  ["Kickoff", "2027-08-30", ""],
  ["Concept review", "2027-09-03", "Sketches and a mock-up of the enclosure"],
  ["Supplier quotes in", "2027-09-10", ""],
  ["Drawings released", "2027-09-15", "With the parts list and the order"],
  ["Mid-point check", WEEK_ONE, ""],
  ["First assembly", "2027-10-08", "Everything fitted once, then taken apart for finishing"],
  ["Bench test", "2027-11-12", "First time the unit is powered on as a whole. Slow runs first, then the full cycle"],
  ["Field trial", "2027-12-03", "Trials until the end of the term"],
];
const CONFIRM = "Owner to be confirmed";
const TBD = "Date to be set";

// Each phase: [name, steps]. A step has a name and owner, and either dates (`on`: first and last day) or a
// `group` number (steps in the same group run in parallel in the same placeholder week). `after` lists the
// step numbers within the phase it waits for; steps without it wait for the previous group.
const PHASES = [
  ["Frame and enclosure", [
    { name: "Trial cuts on scrap", owner: "Person A", on: ["2027-09-06"], notes: "Workshop bench" },
    { name: "Order sheet stock", notes: TBD },
    { name: "Order fasteners", notes: TBD },
    { name: "Deburr stock", on: ["2027-09-09"], after: [3] },
    { name: "Laser cut panels", owner: "Person B", on: ["2027-09-13", "2027-09-14"], after: [4] },
    { name: "Fit check", on: ["2027-09-15"], after: [2, 5] },
    { name: "Panel assembly", owner: "Person C, Person D, Person A", on: ["2027-09-16", "2027-09-17"], after: [6], group: 1 },
    { name: "Corner braces", owner: "Person B", group: 2 },
    { name: "Door hinges", owner: "Person B", group: 3 },
    { name: "Printed cover", owner: "Person A", group: 4 },
  ]],
  ["Drive unit", [
    { name: "Axle bores", owner: "Person C", group: 5, notes: CONFIRM },
    { name: "Bearing block and axle", owner: "Person C", group: 6, notes: CONFIRM },
    { name: "Axle supports", owner: "Person C", group: 6, notes: CONFIRM },
    { name: "Gearbox plate (base)", owner: "Person C", group: 6, notes: CONFIRM },
    { name: "Gearbox plate", owner: "Person C", group: 7, notes: CONFIRM },
  ]],
  ["Power supply", [
    { name: "Cell tray", owner: "Person D", group: 8, notes: "Owner may change" },
    { name: "Tray boards", owner: "Person C", group: 9, notes: "Owner may change" },
  ]],
  ["Other fitting", [
    { name: "Fan bracket", owner: "Person D", group: 10 },
    { name: "Wiring board", owner: "Person C", group: 11 },
    { name: "Wiring clips", owner: "Person C", group: 11 },
    { name: "Vent cut-outs", owner: "Person D", group: 12 },
    { name: "Cooling duct", owner: "Person D", group: 13 },
    { name: "Sensor mast", owner: "Person A", group: 14 },
    { name: "Status lamp", owner: "Person B", group: 15 },
  ]],
  ["Final checks", [
    { name: "Bench run", owner: "Person A, Person C", group: 16, notes: "Full assembly and a systems check before the field trial" },
  ]],
];

const plusDays = (iso, days) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
// Group 2 is the first placeholder week, a short one; later groups take a week each.
const weekOf = (group) => (group === 2 ? [WEEK_ONE, plusDays(WEEK_ONE, 3)] : [plusDays(WEEK_TWO, (group - 3) * 7), plusDays(WEEK_TWO, (group - 3) * 7 + 4)]);

export function seedItems() {
  const items = [{ id: "0", name: "Milestones", owner: "", start: "", end: "", dependsOn: [], status: "", notes: "", kind: "step", locked: false }];
  MILESTONES.forEach(([name, on, notes], n) => items.push({ id: `0.${n + 1}`, name, owner: "", start: on, end: on, dependsOn: [], status: "Not started", notes, kind: "milestone", locked: true }));
  const previous = {};  // group -> ids
  PHASES.forEach(([phase, steps], p) => {
    items.push({ id: String(p + 1), name: phase, owner: "", start: "", end: "", dependsOn: [], status: "", notes: "", kind: "step", locked: false });
    steps.forEach(({ name, owner = "", on, group, after, notes = "" }, n) => {
      const id = `${p + 1}.${n + 1}`;
      const [start, end] = on ? [on[0], on[1] ?? on[0]] : group ? weekOf(group) : ["", ""];
      const dependsOn = after ? after.map((k) => `${p + 1}.${k}`) : group ? previous[group - 1] ?? [] : [];
      items.push({ id, name, owner, start, end, dependsOn, status: "Not started", notes, kind: "step", locked: false });
      if (group) (previous[group] ??= []).push(id);
    });
  });
  return items;
}
