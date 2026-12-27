import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { ColumnsIcon, FilterIcon, MaximizeIcon, MinimizeIcon, PlusIcon, TableIcon, GanttChartIcon, CalendarDaysIcon } from "lucide-react";
import GanttChart from "@/components/Gantt";
import LoadError from "@/components/LoadError";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildTree, lineage, people, send, when } from "@/lib/bom";
import { environmentNote } from "@/lib/fallback";
import { STATUS_LATE, STATUS_NOW, STATUS_SHORT, buildRows, lateItems, layoutFor, matchSteps, overlayPending, relatives, today as todayIso } from "@/lib/plan";
import { stepReadiness } from "@/lib/parts";
import useBom from "@/lib/useBom";
import useSheet from "@/lib/useSheet";
import DeleteStepDialog from "./DeleteStepDialog";
import PlanTable from "./PlanTable";
import SplitPane, { useWidth } from "./SplitPane";
import StepDialog from "./StepDialog";

const ALL = "__all";
const day = (iso) => (iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const stored = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const keep = (key, value) => { try { localStorage.setItem(key, value); } catch { /* private mode: the choice just isn't remembered */ } };
const NARROW = 880;

const lateBreakdown = (late) => {
  const milestones = late.filter((s) => s.kind === "milestone").length, steps = late.length - milestones;
  return `${steps} step${steps === 1 ? "" : "s"} and ${milestones} milestone${milestones === 1 ? "" : "s"} past their last day and not Done`;
};

function Tile({ value, label, warning, title }) {
  return (
    <div className="w-48 min-w-0 shrink-0 snap-start rounded-lg bg-muted px-3 py-1 lg:w-auto" title={title || undefined}>
      <b className="block truncate text-sm tabular-nums" title={String(value)}>{value}</b>
      <span className="block truncate text-xs leading-tight text-muted-foreground" title={label}>{label}{warning && <span className="text-amber-700"> · {warning}</span>}</span>
    </div>
  );
}

function Filter({ label, value, onChange, all, options, className }) {
  const chosen = options.some(([v]) => v === value) ? value : "";
  return (
    <Select value={chosen || ALL} onValueChange={(v) => onChange(v === ALL ? "" : v)}>
      <SelectTrigger size="sm" aria-label={label} className={className}><SelectValue /></SelectTrigger>
      <SelectContent position="popper">
        <SelectItem value={ALL}>{all}</SelectItem>
        {options.map(([v, text]) => <SelectItem key={v} value={v}>{text}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/** A small segmented switch (table / split / chart). */
function Segments({ label, value, onChange, items }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg bg-muted p-0.5">
      {items.map(([v, text, Icon]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}
          className={cn("inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground", value === v && "bg-background text-foreground shadow-sm")}>
          <Icon className="size-3.5" />{text}
        </button>
      ))}
    </div>
  );
}

export default function App() {
  const { data, stale, setStale, load, failed } = useSheet("/api/plan", "/plan.json", "the plan");
  const { bom, load: loadBom } = useBom();
  const [filters, setFilters] = useState({ q: "", section: "", owner: "", status: "" });
  const [viewMode, setViewMode] = useState(() => (["Day", "Week", "Month"].includes(stored("haav-process-scale", "")) ? stored("haav-process-scale", "") : "Week"));
  const [mode, setMode] = useState(() => (["split", "table", "chart"].includes(stored("haav-process-mode", "")) ? stored("haav-process-mode", "") : "split"));
  const [full, setFull] = useState(false);  // the workspace alone, covering the window
  const [groupBy, setGroupBy] = useState(() => (stored("haav-process-group", "") === "person" ? "person" : "phase"));
  const [showLinks, setShowLinks] = useState(() => stored("haav-process-links", "") === "shown");
  const [closed, setClosed] = useState(() => { try { return new Set(JSON.parse(stored("haav-process-closed", '["0"]'))); } catch { return new Set(["0"]); } });  // the milestones group starts closed
  const [selectedId, setSelectedId] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [form, setForm] = useState(null);
  const [doomed, setDoomed] = useState(null);
  const [pending, setPending] = useState({});  // in-place changes being saved: { id: { field: { value, ticket } } }
  const [problem, setProblem] = useState("");
  const [added, setAdded] = useState("");
  const queues = useRef({});
  const tickets = useRef(0);
  const busy = useRef(false);
  busy.current = Boolean(form || doomed);

  const [workspace, width] = useWidth();
  const layout = layoutFor({ mode, width: width || 1200, narrowBelow: NARROW });
  const tableEl = useRef(null);
  const chart = useRef(null);
  const hot = useRef("");
  const scrollY = useRef(0);
  const now = todayIso();

  // One tree for both panes. Changes still being saved show at once, on both sides.
  const steps = useMemo(() => (data?.steps ?? []).map((s) => overlayPending(s, pending[s.id])), [data?.steps, pending]);
  const tree = useMemo(() => buildTree(steps), [steps]);
  // Each step's parts readiness (only steps with linked parts have one); the "Parts short" filter is the ones needing attention.
  const readiness = useMemo(() => new Map(tree.nodes.map((n) => [n.id, stepReadiness(n, bom, now)]).filter(([, r]) => r)), [tree, bom, now]);
  const short = useMemo(() => new Set([...readiness].filter(([, r]) => r.alert).map(([id]) => id)), [readiness]);
  const filtered = useMemo(() => matchSteps(tree.nodes, filters, now, short), [tree, filters, now, short]);
  const rows = useMemo(() => buildRows(tree, filtered, closed, groupBy), [tree, filtered, closed, groupBy]);
  const canEdit = Boolean(data && !data.saved);
  const setFilter = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    load(false);
    loadBom(false);
    // The refresh must not disturb an edit in progress: a cell being typed in, or a picker or dialog open.
    const editing = () => busy.current || document.querySelector(".plan-scroll input, [data-radix-popper-content-wrapper], [role=dialog]");
    const refresh = () => { if (document.visibilityState === "visible" && !editing()) { load(false); loadBom(false); } };
    const timer = setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [load, loadBom]);

  const reload = useCallback(async () => {
    if (!(await load(true))) setStale("Saved, but the plan couldn't be read back yet.");
  }, [load, setStale]);

  /** One or more fields changed in place or by dragging. `expect` holds the values the editor started from. */
  function saveChanges(node, changes, expect) {
    const expectName = "name" in changes ? expect.name : node.name;
    const ticket = ++tickets.current;
    setProblem("");
    setPending((p) => ({ ...p, [node.id]: { ...p[node.id], ...Object.fromEntries(Object.keys(changes).map((f) => [f, { value: changes[f], ticket }])) } }));
    const run = async () => {
      try {
        await send({ action: "update", id: node.id, expectName, changes, expect }, "/api/plan");
        await load(true);
      } catch (e) {
        setProblem(`${node.id} ${node.name}: ${e.message}`);
        await load(true);
      }
      setPending(({ [node.id]: row = {}, ...rest }) => {
        const left = Object.fromEntries(Object.entries(row).filter(([, w]) => w.ticket !== ticket));
        return Object.keys(left).length ? { ...rest, [node.id]: left } : rest;
      });
    };
    queues.current[node.id] = (queues.current[node.id] ?? Promise.resolve()).then(run);
  }
  const shownValue = (s, f) => (f === "dependsOn" ? s.dependsOn.join(", ") : s[f] ?? "");
  const field = (s, name, label, kind = "text") => {
    const waiting = pending[s.id] ?? {};
    const value = name in waiting ? waiting[name].value : shownValue(s, name);
    return { label: `${label} of ${s.id} ${s.name}`, value, kind, saving: name in waiting, disabled: !canEdit, onSave: (v, before) => saveChanges(s, { [name]: v }, { [name]: before }) };
  };

  const open = (m, node) => setForm({ mode: m, node, key: Date.now() });
  const persistClosed = (next) => { keep("haav-process-closed", JSON.stringify([...next])); return next; };
  const toggle = (row) => setClosed((c) => { const next = new Set(c); if (!next.delete(row.id)) next.add(row.id); return persistClosed(next); });
  const setMode2 = (m) => { setMode(m); keep("haav-process-mode", m); };

  // ---- Selection, hover and scroll, shared by the two panes ----
  const rel = useMemo(() => (selectedId && !selectedId.startsWith("@") ? relatives(selectedId, tree.nodes) : { needs: new Set(), blocks: new Set() }), [selectedId, tree.nodes]);
  useEffect(() => { chart.current?.mark({ selected: selectedId, needs: rel.needs, blocks: rel.blocks }); }, [selectedId, rel, layout.show, rows]);
  useEffect(() => { if (selectedId && !selectedId.startsWith("@") && !tree.byId.has(selectedId)) setSelectedId(""); }, [tree, selectedId]);  // someone deleted it

  const hover = useCallback((id) => {
    if (hot.current === id) return;
    hot.current = id;
    const el = tableEl.current;
    if (el) {
      el.querySelectorAll("tr[data-hot]").forEach((r) => r.removeAttribute("data-hot"));
      if (id) el.querySelectorAll(`tr[data-id="${CSS.escape(id)}"]`).forEach((r) => r.setAttribute("data-hot", "1"));
    }
    chart.current?.mark({ hover: id });
  }, []);

  function select(id, from) {
    setSelectedId(id);
    if (!id) return;
    const row = rows.find((r) => r.id === id);
    if (from === "table") chart.current?.reveal(row);
    if (from === "chart") tableEl.current?.querySelector(`tr[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest" });
  }

  const settling = useRef(false);  // a pane that was just brought back reports its own position (0) while it starts up: ignore that
  const syncY = (top, from) => {
    if (settling.current && from === "chart") return;
    scrollY.current = top;
    if (from === "table") chart.current?.scrollY(top);
    else if (tableEl.current && Math.abs(tableEl.current.scrollTop - top) > 0.5) tableEl.current.scrollTop = top;
  };
  // When a pane comes back (after being collapsed or switched away from), it starts where the other left off.
  useLayoutEffect(() => { settling.current = true; }, [layout.show]);  // before the panes' own start-up effects run
  useEffect(() => {
    let second = 0;
    const id = requestAnimationFrame(() => {
      if (tableEl.current) tableEl.current.scrollTop = scrollY.current;
      chart.current?.scrollY(scrollY.current);
      second = requestAnimationFrame(() => { settling.current = false; });
    });
    return () => { cancelAnimationFrame(id); cancelAnimationFrame(second); };
  }, [layout.show]);

  function keys(e) {
    if (e.target.tagName !== "TR") return;  // typing in a cell or a button keeps its own keys
    const i = rows.findIndex((r) => r.id === e.target.dataset.id && r.key === e.target.dataset.key);
    const row = rows[i];
    const go = (j) => {
      const next = rows[Math.max(0, Math.min(rows.length - 1, j))];
      if (!next) return;
      select(next.id, "table");
      requestAnimationFrame(() => tableEl.current?.querySelector(`tr[data-key="${CSS.escape(next.key)}"]`)?.focus());
    };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(rows.length - 1);
    else if (e.key === "ArrowRight" && row?.branch && !row.open) toggle(row);
    else if (e.key === "ArrowLeft" && row?.branch && row.open) toggle(row);
    else if (e.key === "Enter" && canEdit && row?.node) open("update", row.node);
    else if (e.key === "Escape" && selectedId) setSelectedId("");
    else return;
    e.preventDefault();
  }

  useEffect(() => {
    if (!full) return;
    const onKey = (e) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=dialog], [data-radix-popper-content-wrapper]")) setFull(false); };
    document.addEventListener("keydown", onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = before; };
  }, [full]);

  // A link from the BOM page (/process?step=1.3) opens that step: its phases open, it is selected and scrolled into view.
  const wanted = useRef(new URLSearchParams(window.location.search).get("step") ?? "");
  useEffect(() => {
    const id = wanted.current;
    if (!id || !tree.byId.has(id)) return;
    wanted.current = "";
    setClosed((c) => { const next = new Set(c); for (const n of lineage(tree.byId.get(id))) next.delete(n.id); return next; });
    setAdded(id);
  }, [tree]);

  useEffect(() => {
    if (!added || !tree.byId.has(added)) return;
    setSelectedId(added);
    tableEl.current?.querySelector(`tr[data-id="${CSS.escape(added)}"]`)?.scrollIntoView({ block: "center" });
    const timer = setTimeout(() => setAdded(""), 5000);
    return () => clearTimeout(timer);
  }, [added, tree]);

  // ---- Page data ----
  const leaves = tree.nodes.filter((n) => n.leaf);
  const owners = [...new Set(leaves.flatMap((n) => people(n.owner)))].sort();
  const statuses = [...new Set(leaves.map((n) => n.status))].sort().map((v) => [v || "-", v || "(blank)"]);
  const phases = tree.roots.map((n) => [n.id, `${n.id} ${n.name}`]);
  const totals = data?.totals;
  const nextUp = totals?.nextUp && tree.byId.get(totals.nextUp);
  const current = totals?.currentPhase && tree.byId.get(totals.currentPhase);
  const unscheduled = leaves.filter((s) => !(s.start && s.end));
  const options = {
    status: data?.options?.status ?? [],
    people: [...new Set([...(data?.options?.people ?? []), ...owners])].sort().map((p) => ({ value: p, label: p })),
    steps: leaves.filter((n) => n.kind !== "milestone").map((n) => ({ value: n.id, label: `${n.id} ${n.name}`, group: `${lineage(n)[0].id} ${lineage(n)[0].name}` })),
  };
  // One definition of late for the tile, the footer and the Late filter (isLate): steps and milestones whose last day has passed.
  const lateAll = lateItems(leaves, now);
  const lateCount = lateAll.filter((s) => filtered.matched.has(s)).length;
  const shortCount = [...short].filter((id) => filtered.matched.has(tree.byId.get(id))).length;
  const filtering = Boolean(filters.q || filters.section || filters.owner || filters.status);
  const showing = rows.filter((r) => r.kind === "step" || r.kind === "milestone").length;
  const dated = tree.nodes.some((s) => s.rolledStart && s.rolledEnd);
  const environment = environmentNote(data?.environment);

  const milestones = tree.nodes.filter((n) => n.leaf && n.kind === "milestone" && n.start && filtered.visible.has(n));
  const chartPane = !dated
    ? <p className="px-4 py-6 text-muted-foreground">No step has dates yet. Add start and end dates to see the schedule.</p>
    : (
      <GanttChart ref={chart} rows={rows} milestones={milestones} byId={tree.byId} readiness={readiness} viewMode={viewMode} canEdit={canEdit} showLinks={showLinks}
        onSelect={(id) => select(id, "chart")} onHover={hover} onScroll={(top) => syncY(top, "chart")}
        onDates={(s, start, end) => saveChanges(s, { start, end }, { start: s.start, end: s.end })} onOpen={(s) => open("update", tree.byId.get(s.id) ?? s)} />
    );
  const tablePane = (
    <PlanTable rows={rows} byId={tree.byId} nodes={tree.nodes} now={now} readiness={readiness} onEditParts={(n) => open("update", n)} compact={width ? (layout.split ? width * 0.5 : width) < 760 : false} canEdit={canEdit} pending={pending} field={field}
      selectedId={selectedId} rel={rel} added={added} options={options} scrollRef={tableEl}
      onScroll={(e) => syncY(e.currentTarget.scrollTop, "table")} onKeyNav={keys} onHover={hover}
      onSelect={(id) => select(id, "table")} onToggle={toggle} onSave={saveChanges} onOpen={(n) => open("update", n)} onAddUnder={(n) => open("create", n)} />
  );

  const filterControls = (
    <>
      <Filter label="Phase" all="All phases" value={filters.section} onChange={setFilter("section")} options={phases} className="w-48" />
      <Filter label="Owner" all="All owners" value={filters.owner} onChange={setFilter("owner")} options={owners.map((o) => [o, o])} className="w-36" />
      <Filter label="Status" all="All statuses" value={filters.status} onChange={setFilter("status")} className="w-40"
        options={[[STATUS_LATE, `Late (${lateCount})`], [STATUS_NOW, "Happening now"], ...(readiness.size || filters.status === STATUS_SHORT ? [[STATUS_SHORT, `Parts short (${shortCount})`]] : []), ...statuses]} />
    </>
  );
  const chartControls = (
    <>
      <Select value={viewMode} onValueChange={(v) => { setViewMode(v); keep("haav-process-scale", v); }}>
        <SelectTrigger size="sm" aria-label="Chart scale" className="w-24"><SelectValue /></SelectTrigger>
        <SelectContent position="popper">{["Day", "Week", "Month"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
      </Select>
      <Button variant="outline" size="sm" onClick={() => chart.current?.scrollToToday()}><CalendarDaysIcon />Today</Button>
      <label className="flex cursor-pointer items-center gap-1.5 text-xs text-foreground">
        <Checkbox checked={showLinks} onCheckedChange={(c) => { const on = c === true; setShowLinks(on); keep("haav-process-links", on ? "shown" : "hidden"); }} aria-label="Show dependency arrows" />Arrows
      </label>
    </>
  );

  return (
    <main className="flex min-h-dvh flex-col px-5 pt-5 pb-4">
      <PageHeader title="Haav fabrication process" current="Process">
        {stale && !failed
          ? <span className="rounded-md bg-amber-100 px-2 py-0.5 text-amber-900">{stale}</span>
          : data && <>Read {when(data.syncedAt)}{environment && <span className="ml-2 rounded-md bg-amber-100 px-2 py-0.5 text-amber-900">{environment}</span>}</>}
        {readiness.size > 0 && bom.loaded && !bom.ok && <span role="status" className="ml-2 rounded-md bg-amber-100 px-2 py-0.5 text-amber-900">The BOM can't be read: part statuses are unknown</span>}
      </PageHeader>

      {failed && <LoadError message={stale} onRetry={() => load(true)} />}

      {/* On a phone the five tiles are one swipeable row below 1024px: stacked or wrapped, they pushed the table below the first screen. */}
      {data && totals && !full && (
        <div className="-mx-5 mb-3 flex snap-x gap-2 overflow-x-auto scroll-px-5 px-5 pb-1 lg:mx-0 lg:grid lg:grid-cols-[repeat(auto-fit,minmax(170px,1fr))] lg:overflow-visible lg:px-0 lg:pb-0">
          <Tile value={current ? `${current.id} ${current.name}` : "All done"} label={current ? `Current phase, ${current.doneBelow} of ${current.stepsBelow} done` : "Every phase is done"} />
          <Tile value={`${totals.done} of ${totals.steps}`} label="Steps done" warning={totals.blocked ? `${totals.blocked} blocked` : ""} />
          <Tile value={nextUp ? nextUp.name : "—"} label={nextUp ? `Next up, ${day(nextUp.start)}${nextUp.owner ? `, ${nextUp.owner}` : ""}` : "Nothing scheduled"} />
          <Tile value={totals.finish ? day(totals.finish) : "—"} label="Last step ends" warning={lateAll.length ? `${lateAll.length} late` : ""} title={lateAll.length ? lateBreakdown(lateAll) : ""} />
          <Tile value={String(totals.unassigned)} label="Steps with no owner" warning={totals.unscheduled ? `${totals.unscheduled} with no dates` : ""} />
        </div>
      )}

      {data && (
        <Card ref={workspace} className={cn("min-h-[520px] flex-1 gap-0 overflow-hidden py-0", full && "fixed inset-0 z-40 min-h-0 rounded-none border-0")} role={full ? "dialog" : undefined} aria-modal={full || undefined} aria-label={full ? "Plan, full screen" : undefined}>
          <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
            <Input type="search" className="h-8 min-w-40 flex-1 basis-48" placeholder="Search steps, owners, notes" aria-label="Search" value={filters.q} onChange={(e) => setFilter("q")(e.target.value)} />
            {layout.narrow ? (
              <Button variant="outline" size="sm" aria-expanded={showFilters} onClick={() => setShowFilters((s) => !s)}><FilterIcon />Filters</Button>
            ) : filterControls}
            {/* Second row: what the rows show (left) and how the schedule and the page are laid out (right). */}
            <div className="flex basis-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {!layout.narrow && <Button variant="outline" size="sm" onClick={() => setClosed(persistClosed(new Set()))}>Expand all</Button>}
              {!layout.narrow && <Button variant="outline" size="sm" onClick={() => setClosed(persistClosed(new Set([...tree.nodes.filter((n) => !n.leaf).map((n) => n.id), ...rows.filter((r) => r.kind === "group").map((r) => r.id)])))}>Collapse all</Button>}
              <Select value={groupBy} onValueChange={(v) => { setGroupBy(v); keep("haav-process-group", v); }}>
                <SelectTrigger size="sm" aria-label="Group by" className="w-32"><SelectValue /></SelectTrigger>
                <SelectContent position="popper"><SelectItem value="phase">By phase</SelectItem><SelectItem value="person">By person</SelectItem></SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {layout.show !== "table" && chartControls}
              <Segments label="Layout" value={layout.narrow ? layout.show : mode} onChange={setMode2}
                items={layout.narrow ? [["table", "Table", TableIcon], ["chart", "Chart", GanttChartIcon]] : [["table", "Table", TableIcon], ["split", "Split", ColumnsIcon], ["chart", "Chart", GanttChartIcon]]} />
              <Button variant="outline" size="sm" aria-pressed={full} onClick={() => setFull((f) => !f)}>{full ? <><MinimizeIcon />Exit full screen</> : <><MaximizeIcon />Full screen</>}</Button>
              {canEdit && <Button size="sm" onClick={() => open("create", null)}><PlusIcon />Add step</Button>}
            </div>
            </div>
            {layout.narrow && showFilters && <div className="flex basis-full flex-wrap items-center gap-2">{filterControls}
              <Button variant="outline" size="sm" onClick={() => setClosed(persistClosed(new Set()))}>Expand all</Button>
              <Button variant="outline" size="sm" onClick={() => setClosed(persistClosed(new Set(tree.nodes.filter((n) => !n.leaf).map((n) => n.id))))}>Collapse all</Button></div>}
            {problem && (
              <div role="alert" className="flex basis-full flex-wrap items-center justify-between gap-3 rounded-md bg-amber-100 px-3 py-1.5 text-amber-900">
                <span>{problem}</span><Button variant="ghost" size="xs" onClick={() => setProblem("")}>Dismiss</Button>
              </div>
            )}
          </div>
          {tree.nodes.length === 0 ? (
            <p className="px-4 py-8 text-muted-foreground">The plan is empty. Phases are added in the database; steps can then be added here.</p>
          ) : (
            <SplitPane layout={layout} left={tablePane} right={chartPane} onCollapse={setMode2} />
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-3 py-1.5 text-xs text-muted-foreground">
            <span>{showing} of {leaves.length} rows{filtering ? " match the filters" : ""}</span>
            {lateCount > 0 && <span className="font-medium text-red-700" title={lateBreakdown(lateAll)}>{filtering && lateCount !== lateAll.length ? `${lateCount} of ${lateAll.length} late` : `${lateCount} late`}</span>}
            {shortCount > 0 && <span className="font-medium text-red-700" title="Steps starting within two weeks, or late, with a part that isn't ordered">{shortCount} {shortCount === 1 ? "step needs" : "steps need"} parts ordered</span>}
            {unscheduled.length > 0 && <span title={unscheduled.map((s) => `${s.id} ${s.name}`).join(", ")}>{unscheduled.length} with no dates (listed in the table, not drawn on the chart)</span>}
            {canEdit && layout.show !== "table" && <span className="hidden lg:inline">Drag a bar to reschedule it; double-click a step to edit.</span>}
          </div>
        </Card>
      )}

      {form && <StepDialog key={form.key} mode={form.mode} node={form.node} roots={tree.roots} byId={tree.byId} options={data.options} bom={bom} onClose={() => setForm(null)}
        onSaved={async ({ createdId, parentId }) => {
          if (createdId) { setClosed((c) => { const next = new Set(c); for (const n of lineage(tree.byId.get(parentId))) next.delete(n.id); return persistClosed(next); }); setAdded(createdId); }
          await reload();
        }} onDelete={(n) => { setForm(null); setDoomed(n); }} />}
      {doomed && <DeleteStepDialog node={doomed} nodes={tree.nodes} onClose={() => setDoomed(null)} onDeleted={reload} />}
    </main>
  );
}
