import { useEffect, useRef } from "react";
import { Gantt } from "dhtmlx-gantt";
import "dhtmlx-gantt/codebase/dhtmlxgantt.css";
import { people } from "@/lib/bom";

const PROGRESS = { Done: 1, "In progress": 0.5 };
// The library reserves id 0 for the tree root, so item ids are prefixed ("0" is the milestones group).
const tid = (id) => `p${id}`;
const slug = (status) => (status || "not-started").toLowerCase().replace(/\s+/g, "-");
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const date = (s) => new Date(s + "T00:00:00");
const dayAfter = (s) => { const d = date(s); d.setDate(d.getDate() + 1); return d; };  // the library's end is the morning after the last day
const dayBefore = (d) => { const b = new Date(d); b.setDate(b.getDate() - 1); return b; };
const short = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const keyState = (s) => (s.status === "Done" ? "done" : s.status === "Blocked" ? "blocked" : "");

/**
 * Milestones as thin lines down every row (and a line for today), drawn into the chart's data area under the bars,
 * and, while the milestones group is closed, its diamonds side by side on the group's own row (the library's
 * split rows are not in the community build). Those diamonds drag to a new day unless locked; double-click opens the editor.
 */
function drawMarkers(g, dues, viewMode, onOpen, onDates) {
  const area = g.$task_data;
  if (!area) return;
  area.querySelectorAll(".gantt_marker, .key-strip").forEach((e) => e.remove());
  const bars = area.querySelector(".gantt_bars_area");
  const group = g.isTaskExists(tid("0")) ? g.getTask(tid("0")) : null;
  if (group && !group.$open) {
    const top = g.getTaskTop(group.id) + (g.config.row_height - 14) / 2;
    for (const m of dues) {
      const el = document.createElement("div");
      el.className = `key-strip ${keyState(m)}${m.locked ? " locked" : ""}`;
      el.style.left = `${g.posFromDate(date(m.start)) - 7}px`;
      el.style.top = `${top}px`;
      el.title = `${m.id} ${m.name}, ${short(date(m.start))}${m.locked ? " (locked)" : ". Drag to move"}; double-click to edit.`;
      el.setAttribute("data-sid", m.id);
      el.addEventListener("dblclick", () => onOpen?.(m));
      if (!m.locked && !g.config.readonly && onDates) {
        el.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          e.preventDefault(); e.stopPropagation();  // keep the library's own drag handling out of it
          el.setPointerCapture(e.pointerId);
          const x0 = e.clientX, left0 = parseFloat(el.style.left);
          let moved = false;
          const move = (ev) => { moved = true; el.style.left = `${left0 + ev.clientX - x0}px`; };
          const up = (ev) => {
            el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up);
            if (!moved) return;
            const at = g.dateFromPos(left0 + ev.clientX - x0 + 7);
            const day = iso(new Date(at.getTime() + 12 * 3600 * 1000));  // the nearest day
            el.style.left = `${g.posFromDate(date(day)) - 7}px`;
            if (day !== m.start) onDates(m, day, day);
          };
          el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
        });
      }
      area.appendChild(el);
    }
  }
  const add = (d, css, text, title) => {
    const el = document.createElement("div");
    el.className = `gantt_marker ${css}`;
    el.style.left = `${g.posFromDate(d)}px`;
    el.title = title;
    if (text) { const t = document.createElement("div"); t.className = "gantt_marker_content"; t.textContent = text; el.appendChild(t); }
    area.insertBefore(el, bars);
  };
  for (const m of dues) add(date(m.start), `key-date ${keyState(m)} k-${m.start}`, "", `${m.name}, ${m.start}`);  // the diamonds carry the names; a label per line crowds the top row
  add(new Date(), "today", "Today", "Today");
}

// Time scales per view: the header rows and how wide a column may get.
function applyScale(g, viewMode) {
  const month = { unit: "month", step: 1, format: "%F %Y" };
  const weekOf = g.date.date_to_str("%j %M");
  const scales = {
    Day: [month, { unit: "day", step: 1, format: "%j %D" }],
    Week: [month, { unit: "week", step: 1, format: (d) => `${weekOf(d)} – ${weekOf(g.date.add(d, 6, "day"))}` }],
    Month: [{ unit: "year", step: 1, format: "%Y" }, { unit: "month", step: 1, format: "%M" }],
  };
  g.config.scales = scales[viewMode] ?? scales.Week;
  g.config.min_column_width = { Day: 36, Week: 120, Month: 110 }[viewMode] ?? 60;
}

/**
 * The schedule as a Gantt chart (DHTMLX Gantt, community edition): a tree of phases and steps on the left, bars on
 * the right; milestones are diamonds in their place in the tree and thin lines across every row.
 * Dragging a bar (or its ends) or a diamond calls onDates, unless the item is locked; double-click opens the editor.
 * With `fill` the chart takes whatever height its box gives it (the full-screen view) instead of sizing to its rows.
 * `groupBy` is "phase" (the plan's own tree) or "person" (a row per owner, with each of their steps under it; a shared
 * step appears under each owner). Dependency arrows show only with `showLinks`.
 */
export default function GanttChart({ steps, viewMode, canEdit, onDates, onOpen, fill = false, groupBy = "phase", showLinks = false }) {
  const target = useRef(null);
  const chart = useRef(null);
  const shown = useRef({ dues: [], viewMode });  // what the marker lines are drawn from, for re-draws the library triggers
  const handlers = useRef({});
  const opened = useRef({});  // tree rows the user opened or closed, kept across re-parses (the milestones group starts closed)
  // Tasks carry only the item's id: the library deep-copies a task when a drag starts, and a tree node would
  // drag its parent and children (and their parents...) along with it.
  const nodes = new Map(steps.map((s) => [s.id, s]));
  handlers.current = { onDates, onOpen, node: (t) => nodes.get(t.sid) };

  const dated = steps.filter((s) => s.rolledStart && s.rolledEnd);
  const ids = new Set(dated.map((s) => s.id));
  const parentOf = (id) => { const p = id.split("."); p.pop(); const parent = p.join("."); return ids.has(parent) ? tid(parent) : 0; };
  const taskOf = (s) => {
    const kind = !s.leaf ? "phase" : s.kind === "milestone" ? "key" : "step";
    return {
      id: tid(s.id), text: s.name, owner: s.owner, aside: s.owner, parent: parentOf(s.id), open: opened.current[s.id] ?? s.id !== "0", kind, sid: s.id, label: s.id,  // aside: the words beside a step's bar
      type: kind === "phase" ? "project" : kind === "key" ? "milestone" : "task",
      start_date: date(s.rolledStart), ...(kind === "key" ? {} : { end_date: dayAfter(s.rolledEnd) }),
      progress: kind === "step" ? PROGRESS[s.status] ?? 0 : kind === "phase" ? (s.stepsBelow ? s.doneBelow / s.stepsBelow : 0) : 0,
      status: s.leaf ? s.status : s.rolledStatus, readonly: Boolean(s.locked), locked: Boolean(s.locked),
    };
  };
  const dues = dated.filter((s) => s.leaf && s.kind === "milestone");
  let data, links;
  if (groupBy !== "person") {
    data = dated.map(taskOf);
    links = dated.filter((s) => s.leaf).flatMap((s) => s.dependsOn.filter((d) => ids.has(d)).map((d) => ({ id: `${d}>${s.id}`, source: tid(d), target: tid(s.id), type: "0" })));
  } else {
    // The milestones group as it is, then a row per person with their steps under it.
    const work = dated.filter((s) => s.leaf && s.kind !== "milestone");
    const names = [...new Set(work.flatMap((s) => people(s.owner)))].sort((a, b) => a.localeCompare(b));
    const groups = [...names.map((n) => [n, work.filter((s) => people(s.owner).includes(n))]), ["No owner", work.filter((s) => !people(s.owner).length)]].filter(([, list]) => list.length);
    const where = new Map();  // step id -> task ids it appears as
    data = [...dated.filter((s) => s.id === "0" || (s.kind === "milestone" && parentOf(s.id) === tid("0"))).map(taskOf)];
    groups.forEach(([name, list], n) => {
      const gid = `g${n}`, sid = `@${name}`;
      const start = list.map((s) => s.rolledStart).sort()[0], end = list.map((s) => s.rolledEnd).sort().at(-1);
      data.push({ id: gid, text: name, owner: "", parent: 0, open: opened.current[sid] ?? true, kind: "phase", sid, label: "", type: "project",
        start_date: date(start), end_date: dayAfter(end), progress: list.filter((s) => s.status === "Done").length / list.length, status: "", readonly: false, locked: false, count: list.length });
      for (const s of list) { const id = `${gid}:${s.id}`; data.push({ ...taskOf(s), id, parent: gid, aside: s.name }); (where.get(s.id) ?? where.set(s.id, []).get(s.id)).push(id); }  // under a person, the bar says what the step is
    });
    links = work.flatMap((s) => s.dependsOn.filter((d) => where.has(d)).flatMap((d) => (where.get(d)).flatMap((from) => (where.get(s.id) ?? []).map((to) => ({ id: `${from}>${to}`, source: from, target: to, type: "0" })))));
  }
  const rows = data.length;
  // Tree nodes point back at their parents, so the change key leaves them out.
  const key = JSON.stringify([data, links, canEdit, viewMode, showLinks]);

  useEffect(() => {
    const g = Gantt.getGanttInstance();
    chart.current = g;
    g.plugins({ tooltip: true });  // the community build has no marker plugin, so milestone lines are drawn by hand below
    Object.assign(g.config, {
      row_height: 32, bar_height: 20, scale_height: 48, grid_width: 300, min_grid_column_width: 60,
      duration_unit: "day", open_tree_initially: true, show_errors: false, smart_rendering: false,  // a few dozen rows: render them all, so every bar is there to scroll to
      drag_links: false, drag_progress: false, details_on_dblclick: false, details_on_create: false, show_tasks_outside_timescale: true,
      round_dnd_dates: false, time_step: 24 * 60,  // a drag moves by whole days on every scale (the default rounds to the scale's column: a month, on the month scale)
      columns: [
        { name: "text", label: "Phase / step", tree: true, width: "*", template: (t) => `<span class="gid">${esc(t.label)}</span>${esc(t.text)}${t.locked ? '<span class="glock" title="Dates locked">🔒</span>' : ""}` },
      ],
    });
    g.templates.grid_file = () => "";
    g.templates.grid_folder = () => "";
    g.templates.task_class = (s, e, t) => `${t.kind === "phase" ? "phase" : t.kind === "key" ? `key ${keyState(t)}` : `status-${slug(t.status)}`}${t.locked ? " locked" : ""}`;
    g.templates.grid_row_class = (s, e, t) => (t.kind === "phase" ? "phase-row" : "");
    g.templates.task_row_class = (s, e, t) => (t.kind === "phase" ? "phase-row" : "");
    g.templates.task_text = (s, e, t) => (t.kind === "phase" ? esc(t.text) : "");  // a step's owner sits beside its bar: on the month scale a bar is a few pixels wide
    g.templates.rightside_text = (s, e, t) => (t.kind === "key" ? `${esc(t.text)} · ${short(s)}` : t.kind === "step" ? esc(t.aside || "") : "");
    g.templates.tooltip_text = (s, e, t) => {
      const st = handlers.current.node(t);
      if (!st) return t.count ? `<div class="gtitle">${esc(t.text)}</div><div>${t.count} step${t.count === 1 ? "" : "s"}</div>` : esc(t.text);
      const when = t.kind === "key" ? short(date(st.start)) : `${short(date(st.rolledStart))} to ${short(date(st.rolledEnd))}`;
      const line = t.kind === "key" ? ["Milestone", when, st.status, st.locked ? "locked" : ""]
        : st.leaf ? [st.owner || "No owner yet", when, st.status, st.locked ? "locked" : ""]
        : [`${st.doneBelow} of ${st.stepsBelow} steps done`, when, st.rolledStatus];
      return `<div class="gtitle">${esc(`${st.id} ${st.name}`)}</div><div>${esc(line.filter(Boolean).join(" · "))}</div>${st.notes ? `<div class="gnote">${esc(st.notes)}</div>` : ""}`;
    };
    g.attachEvent("onBeforeTaskDrag", (id) => { const t = g.getTask(id); return !g.config.readonly && !t.locked && (t.kind === "step" || t.kind === "key"); });
    g.attachEvent("onAfterTaskDrag", (id) => {
      const t = g.getTask(id);
      const st = handlers.current.node(t);
      if (!st) return;
      if (t.kind === "step") handlers.current.onDates?.(st, iso(t.start_date), iso(dayBefore(t.end_date)));
      else if (t.kind === "key") handlers.current.onDates?.(st, iso(t.start_date), iso(t.start_date));
    });
    g.attachEvent("onTaskDblClick", (id) => {
      const t = id && g.isTaskExists(id) ? g.getTask(id) : null;
      const st = t && handlers.current.node(t);
      if (st) handlers.current.onOpen?.(st);
      return false;
    });
    g.attachEvent("onGanttRender", () => drawMarkers(g, shown.current.dues, shown.current.viewMode, handlers.current.onOpen, handlers.current.onDates));
    g.attachEvent("onTaskOpened", (id) => { opened.current[g.getTask(id).sid] = true; });
    g.attachEvent("onTaskClosed", (id) => { opened.current[g.getTask(id).sid] = false; drawMarkers(g, shown.current.dues, shown.current.viewMode, handlers.current.onOpen, handlers.current.onDates); });
    g.attachEvent("onBeforeLightbox", () => false);
    g.attachEvent("onLinkDblClick", () => false);
    g.attachEvent("onBeforeLinkDelete", () => false);
    g.init(target.current);
    const sizes = new ResizeObserver(() => g.setSizes());  // the box changes size going full screen
    sizes.observe(target.current);
    return () => { sizes.disconnect(); g.destructor(); chart.current = null; };
  }, []);

  const lastView = useRef(null);
  useEffect(() => {
    const g = chart.current;
    if (!g) return;
    g.config.readonly = !canEdit;
    g.config.show_links = showLinks;
    applyScale(g, viewMode);
    shown.current = { dues, viewMode };
    const was = g.getScrollState();
    g.clearAll();
    g.parse({ data, links });
    g.render();
    g.setSizes();
    drawMarkers(g, dues, viewMode, handlers.current.onOpen, handlers.current.onDates);
    // Open at today; after that, an edit redraws the chart where it was (a new scale starts at today again).
    if (lastView.current === viewMode) g.scrollTo(was.x, was.y);
    else g.scrollTo(Math.max(0, g.posFromDate(new Date()) - 200), null);
    lastView.current = viewMode;
  }, [key]);  // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={target} className={`gantt-target scale-${viewMode.toLowerCase()}${fill ? " gantt-fill" : ""}`} role="region" aria-label="Schedule chart" style={fill ? undefined : { height: 48 + rows * 32 + 20 }} />;
}
