import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Gantt } from "dhtmlx-gantt";
import "dhtmlx-gantt/codebase/dhtmlxgantt.css";
import { ROW_HEIGHT, addDays, daysBetween, dependencyIssues, isLate, isoDay, openingLeft, today as todayIso } from "@/lib/plan";

export const SCALE_HEIGHT = 48;
const PROGRESS = { Done: 1, "In progress": 0.5 };
const tid = (key) => `r${key}`;  // the library reserves id 0 for the tree root, and "0" is the milestones group
const rowKey = (id) => String(id).slice(1);
const slug = (status) => (status || "not-started").toLowerCase().replace(/\s+/g, "-");
const date = (s) => new Date(s + "T00:00:00");
const dayAfter = (s) => date(addDays(s, 1));  // the library's end is the morning after the last day
const short = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** The chart's note about a step's parts, beside its bar: { text, level, alert }, or null for a step with none. */
function partsNote(r) {
  if (!r) return null;
  return { text: r.level === "unknown" && !r.here ? "parts status unknown" : `${r.alert ? "⚠ " : ""}${r.here} of ${r.total} parts here`, level: r.done ? "unknown" : r.level, alert: r.alert, detail: r.detail };
}
const keyState = (s) => (s.status === "Done" ? "done" : s.status === "Blocked" ? "blocked" : "");

// Time scales: the header rows and how wide a column may get.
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

/** Row bands (hover, selection, what a step waits on and what waits on it) drawn under the bars. */
function paintBands(g, rows, marks) {
  const area = g.$task_data?.querySelector(".gantt_bars_area")?.parentNode ?? g.$task_data;
  if (!area) return;
  area.querySelectorAll(".row-band").forEach((e) => e.remove());
  const bars = area.querySelector(".gantt_bars_area");
  rows.forEach((row, i) => {
    const kinds = [row.id === marks.selected && "selected", marks.needs?.has(row.id) && "needs", marks.blocks?.has(row.id) && "blocks", row.id === marks.hover && "hot"].filter(Boolean);
    for (const kind of kinds) {
      const el = document.createElement("div");
      el.className = `row-band ${kind}`;
      el.style.top = `${i * ROW_HEIGHT}px`;
      area.insertBefore(el, bars);
    }
  });
}

/**
 * Milestones as thin lines down every row (and a line for today), drawn into the chart's data area under the bars, and,
 * while the milestones group is closed, its diamonds side by side on the group's own row (the library's split rows are
 * not in the community build). Those diamonds drag to a new day unless locked; double-click opens the editor.
 */
function drawMarkers(g, rows, dues, onOpen, onDates, onSelect) {
  const area = g.$task_data;
  if (!area) return;
  area.querySelectorAll(".gantt_marker, .key-strip").forEach((e) => e.remove());
  const bars = area.querySelector(".gantt_bars_area");
  const at = rows.findIndex((r) => r.id === "0" && r.branch && !r.open);
  if (at >= 0) {
    const top = at * ROW_HEIGHT + (ROW_HEIGHT - 14) / 2;
    for (const m of dues) {
      const el = document.createElement("div");
      el.className = `key-strip ${keyState(m)}${m.locked ? " locked" : ""}`;
      el.style.left = `${g.posFromDate(date(m.start)) - 7}px`;
      el.style.top = `${top}px`;
      el.title = `${m.id} ${m.name}, ${short(date(m.start))}${m.locked ? " (locked)" : ". Drag to move"}; double-click to edit.`;
      el.setAttribute("data-sid", m.id);
      el.addEventListener("click", () => onSelect?.(m.id));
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
            if (!moved) { onSelect?.(m.id); return; }
            const day = isoDay(new Date(g.dateFromPos(left0 + ev.clientX - x0 + 7).getTime() + 12 * 3600 * 1000));  // the nearest day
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
  for (const m of dues) add(date(m.start), `key-date ${keyState(m)} k-${m.start}`, "", `${m.name}, ${m.start}`);
  add(new Date(), "today", "Today", "Today");
}

/**
 * The right-hand pane of the process page: the schedule as a timeline (DHTMLX Gantt, community edition) with one row per
 * entry of `rows`, in the same order and at the same height as the table beside it. The library's own grid is switched
 * off; the table is the grid. The parent drives vertical scroll through the ref (and hears it through onScrollY), so the
 * two panes move together, and tells it what is hovered/selected through `highlight`.
 *
 * Dragging a bar (or its ends) or a diamond calls onDates unless the step is locked; double-click opens the editor.
 */
const GanttChart = forwardRef(function GanttChart({ rows, milestones, byId, readiness, viewMode, canEdit, showLinks, onSelect, onHover, onDates, onOpen, onScroll }, ref) {
  const target = useRef(null);
  const chart = useRef(null);
  const live = useRef({});  // what the library's callbacks read: always the latest props
  const marks = useRef({ hover: "", selected: "", needs: new Set(), blocks: new Set() });
  const lastScale = useRef(null);
  const now = todayIso();

  const dues = milestones;  // every dated milestone in view, even while the milestones group is closed (its rows are hidden)
  const tasks = rows.map((row) => {
    const s = row.node;
    const dated = Boolean(row.start && row.end);
    const late = Boolean(s && isLate(s, now));
    const task = {
      id: tid(row.key), text: row.name, sid: row.id, parent: 0, open: true, kind: row.kind === "milestone" ? "key" : row.kind === "step" ? "step" : "phase",
      type: row.kind === "milestone" ? "milestone" : "task",  // phase and person bands are plain tasks (a "project" with no children collapses to one day)
      owner: s?.owner ?? "", status: s ? (s.leaf ? s.status : s.rolledStatus) : "", readonly: Boolean(s?.locked), locked: Boolean(s?.locked), late,
      lateDays: late ? daysBetween(row.kind === "milestone" ? s.start : s.end, now) : 0, count: row.count ?? 0,
      conflict: s ? dependencyIssues(s, byId).length > 0 : false,
      parts: row.kind === "step" && s ? partsNote(readiness.get(s.id)) : null,
      aside: row.kind === "step" && row.depth === 1 && row.key.includes(":") ? s.name : s?.owner ?? "",  // under a person, the bar says what the step is
      progress: row.kind === "step" ? PROGRESS[s.status] ?? 0 : row.kind === "phase" ? (s.stepsBelow ? s.doneBelow / s.stepsBelow : 0) : row.kind === "group" ? (row.count ? row.done / row.count : 0) : 0,
    };
    if (!dated) return { ...task, start_date: date(now), end_date: date(now), unscheduled: true };
    return { ...task, start_date: date(row.start), ...(row.kind === "milestone" ? {} : { end_date: dayAfter(row.end) }) };
  });
  const rowsByKey = new Map(rows.map((r) => [r.key, r]));
  const links = [];
  for (const row of rows) {
    if (row.kind !== "step" || !row.node?.dependsOn.length) continue;
    for (const dep of row.node.dependsOn) {
      for (const from of rows.filter((r) => r.id === dep && r.kind !== "group")) {
        const conflict = dependencyIssues(row.node, byId).some((i) => i.id === dep);
        links.push({ id: `${from.key}>${row.key}`, source: tid(from.key), target: tid(row.key), type: "0", conflict, from: dep, to: row.id });
      }
    }
  }
  live.current = { rows, rowsByKey, onSelect, onHover, onDates, onOpen, onScroll, showLinks, dues };
  // Tree nodes point back at their parents, so the change key leaves them out.
  const key = JSON.stringify([tasks.map((t) => [t.id, t.text, t.start_date, t.end_date, t.status, t.owner, t.locked, t.late, t.conflict, t.aside, t.progress, t.unscheduled, t.parts && [t.parts.text, t.parts.level, t.parts.alert]]), links.map((l) => [l.id, l.conflict]), dues.map((m) => [m.id, m.start, m.status, m.locked]), canEdit, viewMode, now]);

  useImperativeHandle(ref, () => ({
    scrollY(top) { const g = chart.current; if (g && Math.abs(g.getScrollState().y - top) > 0.5) g.scrollTo(null, top); },
    scrollToToday() { const g = chart.current; g?.scrollTo(Math.max(0, g.posFromDate(new Date()) - g.$task.offsetWidth / 3), null); },
    scrollState: () => chart.current?.getScrollState() ?? { x: 0, y: 0 },
    scrollX(x) { chart.current?.scrollTo(x, null); },
    /** Brings a row's bar into the visible dates if it is off to the side. */
    reveal(row) {
      const g = chart.current;
      if (!g || !row?.start) return;
      const left = g.posFromDate(date(row.start)), right = g.posFromDate(dayAfter(row.end || row.start)), view = g.getScrollState().x, width = g.$task.offsetWidth;
      if (left < view || right > view + width) g.scrollTo(Math.max(0, left - width / 4), null);
    },
    /** What the panes' shared state says to mark: hovered row, selected row, and its neighbours in the dependency graph. */
    mark(next) {
      const was = marks.current.selected;
      marks.current = { ...marks.current, ...next };
      const g = chart.current;
      if (!g) return;
      if (marks.current.selected !== was) g.render();  // the arrows of the selected step show even when arrows are off
      else paintBands(g, live.current.rows, marks.current);
    },
  }), []);

  useEffect(() => {
    const g = Gantt.getGanttInstance();
    chart.current = g;
    if (import.meta.env.DEV) window.__gantt = g;  // for the browser tests
    g.plugins({ tooltip: true });  // the community build has no marker plugin, so milestone lines are drawn by hand below
    Object.assign(g.config, {
      show_grid: false, row_height: ROW_HEIGHT, bar_height: 20, scale_height: SCALE_HEIGHT,
      duration_unit: "day", open_tree_initially: true, show_errors: false, smart_rendering: false,  // a few dozen rows: render them all, so every bar is there to scroll to
      drag_links: false, drag_progress: false, details_on_dblclick: false, details_on_create: false, show_tasks_outside_timescale: true, select_task: false, order_branch: false,
      round_dnd_dates: false, time_step: 24 * 60,  // a drag moves by whole days on every scale (the default rounds to the scale's column: a month, on the month scale)
      show_links: true, autofit: false, fit_tasks: false,
      touch: "force",  // the chart scrolls with a swipe on a phone (without this the library decides it isn't a touch device and the chart can't be moved)
    });
    g.templates.task_class = (s, e, t) => `${t.kind === "phase" ? "phase" : t.kind === "key" ? `key ${keyState(t)}` : `status-${slug(t.status)}`}${t.locked ? " locked" : ""}${t.late ? " is-late" : ""}${t.conflict ? " has-conflict" : ""}`;
    g.templates.task_row_class = (s, e, t) => (t.kind === "phase" ? "phase-row" : "");
    g.templates.task_text = (s, e, t) => (t.kind === "phase" ? esc(t.text) : "");  // a step's owner sits beside its bar: on the month scale a bar is a few pixels wide
    g.templates.rightside_text = (s, e, t) => (t.kind === "key" ? `${esc(t.text)} · ${short(s)}${t.late ? ` · ${t.lateDays}d late` : ""}` : t.kind === "step" ? `${esc(t.aside || "")}${t.late ? `<span class="late-note">${t.aside ? "&nbsp;·&nbsp;" : ""}${t.lateDays}d late</span>` : ""}${t.parts ? `<span class="parts-note parts-${t.parts.level}${t.parts.alert ? " parts-alert" : ""}">${t.aside || t.late ? "&nbsp;·&nbsp;" : ""}${esc(t.parts.text)}</span>` : ""}` : "");
    g.templates.link_class = (l) => {
      const sel = marks.current.selected, related = sel && (l.from === sel || l.to === sel);
      return `${live.current.showLinks || related ? "" : "link-hidden "}${l.conflict ? "link-conflict " : ""}${related ? "link-related" : ""}`;
    };
    g.templates.tooltip_text = (s, e, t) => {
      const row = live.current.rowsByKey.get(rowKey(t.id));
      const st = row?.node;
      if (!st) return t.count ? `<div class="gtitle">${esc(t.text)}</div><div>${t.count} step${t.count === 1 ? "" : "s"}</div>` : esc(t.text);
      const when = t.kind === "key" ? short(date(st.start)) : `${short(date(st.rolledStart))} to ${short(date(st.rolledEnd))}`;
      const issues = dependencyIssues(st, byIdRef.current);
      const line = t.kind === "key" ? ["Milestone", when, st.status, st.locked ? "locked" : "", t.late ? `${t.lateDays} days late` : ""]
        : st.leaf ? [st.owner || "No owner yet", when, st.status, st.locked ? "locked" : "", t.late ? `${t.lateDays} days late` : ""]
        : [`${st.doneBelow} of ${st.stepsBelow} steps done`, when, st.rolledStatus];
      const partsLine = t.parts ? `<div class="${t.parts.alert ? "gwarn" : ""}">Parts: ${esc(t.parts.text.replace("⚠ ", ""))}${t.parts.detail ? ` (${esc(t.parts.detail)})` : ""}</div>` : "";
      const warn = issues.length ? `<div class="gwarn">Starts before ${esc(issues.map((i) => `${i.id} finishes (${short(date(i.end))})`).join(", "))}</div>` : "";
      return `<div class="gtitle">${esc(`${st.id} ${st.name}`)}</div><div>${esc(line.filter(Boolean).join(" · "))}</div>${warn}${partsLine}${st.notes ? `<div class="gnote">${esc(st.notes)}</div>` : ""}`;
    };
    g.attachEvent("onBeforeTaskDrag", (id) => { const t = g.getTask(id); return !g.config.readonly && !t.locked && (t.kind === "step" || t.kind === "key"); });
    g.attachEvent("onAfterTaskDrag", (id) => {
      const t = g.getTask(id), row = live.current.rowsByKey.get(rowKey(id)), st = row?.node;
      if (!st) return;
      if (t.kind === "step") live.current.onDates?.(st, isoDay(t.start_date), isoDay(new Date(t.end_date.getTime() - 12 * 3600 * 1000)));
      else if (t.kind === "key") live.current.onDates?.(st, isoDay(t.start_date), isoDay(t.start_date));
    });
    g.attachEvent("onTaskClick", (id) => { const row = live.current.rowsByKey.get(rowKey(id)); if (row) live.current.onSelect?.(row.id); return true; });
    g.attachEvent("onEmptyClick", () => { live.current.onSelect?.(""); });
    g.attachEvent("onTaskDblClick", (id) => {
      const row = id && live.current.rowsByKey.get(rowKey(id));
      if (row?.node) live.current.onOpen?.(row.node);
      return false;
    });
    g.attachEvent("onGanttScroll", (oldLeft, oldTop, left, top) => live.current.onScroll?.(top, left));  // the library passes the old position first
    g.attachEvent("onGanttRender", () => {
      drawMarkers(g, live.current.rows, live.current.dues, live.current.onOpen, live.current.onDates, live.current.onSelect);
      paintBands(g, live.current.rows, marks.current);
    });
    g.attachEvent("onBeforeLightbox", () => false);
    g.attachEvent("onLinkDblClick", () => false);
    g.attachEvent("onBeforeLinkDelete", () => false);
    g.attachEvent("onBeforeTaskMove", () => false);
    g.init(target.current);
    const node = target.current;
    // The row under the pointer, from its height: the library only names a row while the pointer is on its bar.
    const move = (e) => {
      const y = e.clientY - node.getBoundingClientRect().top - SCALE_HEIGHT + g.getScrollState().y;
      live.current.onHover?.(e.clientY - node.getBoundingClientRect().top < SCALE_HEIGHT ? "" : live.current.rows[Math.floor(y / ROW_HEIGHT)]?.id ?? "");
    };
    const leave = () => live.current.onHover?.("");
    node.addEventListener("mousemove", move);
    node.addEventListener("mouseleave", leave);
    const sizes = new ResizeObserver(() => g.setSizes());  // the pane changes size when the divider moves
    sizes.observe(node);
    return () => { node.removeEventListener("mousemove", move); node.removeEventListener("mouseleave", leave); sizes.disconnect(); g.destructor(); chart.current = null; lastScale.current = null; };
  }, []);

  const byIdRef = useRef(byId);
  byIdRef.current = byId;

  useEffect(() => {
    const g = chart.current;
    if (!g) return;
    g.config.readonly = !canEdit;
    applyScale(g, viewMode);
    const was = g.getScrollState();
    g.clearAll();
    g.parse({ data: tasks, links });
    g.render();
    g.setSizes();
    // Open at today, or at the next work when that is weeks away; after that, an edit redraws the chart where it was (a new scale starts at the opening again).
    if (lastScale.current === viewMode) g.scrollTo(was.x, was.y);
    else {
      const starts = tasks.filter((t) => t.kind === "step" && !t.unscheduled && t.status !== "Done").map((t) => t.start_date.getTime());
      const toToday = () => g.scrollTo(openingLeft({ todayX: g.posFromDate(new Date()), nextX: starts.length ? g.posFromDate(new Date(Math.min(...starts))) : null, width: g.$task.offsetWidth }), null);
      toToday();
      requestAnimationFrame(() => requestAnimationFrame(() => chart.current === g && toToday()));  // once the pane has its real width
    }
    lastScale.current = viewMode;
  }, [key]);  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { chart.current?.render(); }, [showLinks]);

  return <div ref={target} className={`gantt-target scale-${viewMode.toLowerCase()}`} />;
});

export default GanttChart;
