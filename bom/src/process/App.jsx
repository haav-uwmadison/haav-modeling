import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import { ChevronDownIcon, ChevronRightIcon, DiamondIcon, EyeIcon, EyeOffIcon, LockIcon, LockOpenIcon, MaximizeIcon, MinimizeIcon, PencilIcon, PlusIcon } from "lucide-react";
import EditableCell from "@/components/EditableCell";
import MultiPick from "@/components/MultiPick";
import GanttChart from "@/components/Gantt";
import PageHeader from "@/components/PageHeader";
import { StatusBadge, StatusSelect } from "@/components/StatusSelect";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buildTree, filterTree, lineage, send, subtree, when, people } from "@/lib/bom";
import useSheet from "@/lib/useSheet";
import DeleteStepDialog from "./DeleteStepDialog";
import StepDialog from "./StepDialog";

const ALL = "__all";
const day = (iso) => (iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const today = () => new Date().toISOString().slice(0, 10);

function Tile({ value, label, warning }) {
  return (
    <Card className="gap-0 border-0 bg-muted px-4 py-3 shadow-none">
      <b className="text-xl tabular-nums">{value}</b>
      <span className="text-xs text-muted-foreground">{label}</span>
      {warning && <span className="text-xs text-amber-700 dark:text-amber-300">{warning}</span>}
    </Card>
  );
}

function Filter({ label, value, onChange, all, options, className }) {
  const chosen = options.some(([v]) => v === value) ? value : "";
  return (
    <Select value={chosen || ALL} onValueChange={(v) => onChange(v === ALL ? "" : v)}>
      <SelectTrigger aria-label={label} className={className}><SelectValue /></SelectTrigger>
      <SelectContent position="popper">
        <SelectItem value={ALL}>{all}</SelectItem>
        {options.map(([v, text]) => <SelectItem key={v} value={v}>{text}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

const Note = ({ children, warn }) => <span className={cn("block text-xs font-normal", warn ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>{children}</span>;

export default function App() {
  const { data, stale, setStale, load } = useSheet("/api/plan", "/plan.json");
  const [filters, setFilters] = useState({ q: "", section: "", owner: "", status: "" });
  const [viewMode, setViewMode] = useState("Month");
  const [chartOpen, setChartOpen] = useState(() => localStorage.getItem("haav-process-chart") !== "hidden");
  const [full, setFull] = useState(false);  // the chart alone, covering the window
  const [groupBy, setGroupBy] = useState(() => (localStorage.getItem("haav-process-group") === "person" ? "person" : "phase"));
  const [showLinks, setShowLinks] = useState(() => localStorage.getItem("haav-process-links") === "shown");
  useEffect(() => {
    if (!full) return;
    const onKey = (e) => { if (e.key === "Escape" && !e.defaultPrevented) setFull(false); };
    document.addEventListener("keydown", onKey);
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = before; };
  }, [full]);
  const [closed, setClosed] = useState(() => new Set());
  const [form, setForm] = useState(null);
  const [doomed, setDoomed] = useState(null);
  const [pending, setPending] = useState({});  // in-place changes being saved: { id: { field: { value, ticket } } }
  const [problem, setProblem] = useState("");
  const [added, setAdded] = useState("");
  const queues = useRef({});
  const tickets = useRef(0);
  const busy = useRef(false);
  busy.current = Boolean(form || doomed);

  const tree = useMemo(() => buildTree(data?.steps ?? []), [data?.steps]);
  const filtered = useMemo(() => filterTree(tree.nodes, filters, (x) => [x.id, x.name, x.owner, x.notes, x.status].join(" ")), [tree, filters]);
  const canEdit = Boolean(data && !data.saved);
  const setFilter = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    load(false);
    const refresh = () => { if (document.visibilityState === "visible" && !busy.current) load(false); };
    const timer = setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [load]);

  useEffect(() => {
    if (!added || !tree.byId.has(added)) return;
    document.querySelector(`tr[data-id="${added}"]`)?.scrollIntoView({ block: "center" });
    const timer = setTimeout(() => setAdded(""), 5000);
    return () => clearTimeout(timer);
  }, [added, tree]);

  const reload = useCallback(async () => {
    if (!(await load(true))) setStale("Saved, but the plan couldn't be read back yet.");
  }, [load, setStale]);

  /** One or more fields changed in place. `expect` holds the values the editor started from. */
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

  const open = (mode, node) => setForm({ mode, node, key: Date.now() });
  const toggle = (id) => setClosed((c) => { const next = new Set(c); if (!next.delete(id)) next.add(id); return next; });
  const owners = [...new Set(tree.nodes.filter((n) => n.leaf).flatMap((n) => people(n.owner)))].sort();
  const statuses = [...new Set(tree.nodes.filter((n) => n.leaf).map((n) => n.status))].sort().map((v) => [v || "-", v || "(blank)"]);
  const phases = tree.roots.map((n) => [n.id, `${n.id} ${n.name}`]);
  const totals = data?.totals;
  const nextUp = totals?.nextUp && tree.byId.get(totals.nextUp);
  const current = totals?.currentPhase && tree.byId.get(totals.currentPhase);
  const unscheduled = tree.nodes.filter((s) => s.leaf && !(s.start && s.end));
  const peopleOptions = [...new Set([...(data?.options?.people ?? []), ...owners])].sort().map((p) => ({ value: p, label: p }));
  const stepOptions = tree.nodes.filter((n) => n.leaf).map((n) => ({ value: n.id, label: `${n.id} ${n.name}`, group: `${lineage(n)[0].id} ${lineage(n)[0].name}` }));
  const { matched, visible, forcedOpen } = filtered;

  const field = (s, name, label, kind = "text") => {
    const waiting = pending[s.id] ?? {};
    const value = name in waiting ? waiting[name].value : shownValue(s, name);
    return { label: `${label} of ${s.id} ${s.name}`, value, kind, saving: name in waiting, disabled: !canEdit,
      onSave: (v, before) => saveChanges(s, { [name]: v }, { [name]: before }) };
  };

  const rows = (n, depth) => {
    if (!visible.has(n)) return [];
    const branch = !n.leaf;
    const isOpen = forcedOpen || !closed.has(n.id);
    const waiting = pending[n.id] ?? {};
    const Chevron = isOpen ? ChevronDownIcon : ChevronRightIcon;
    const late = n.leaf && n.end && n.end < today() && n.status !== "Done";
    const milestone = n.leaf && n.kind === "milestone";
    const reveal = "opacity-0 transition-opacity group-hover/row:opacity-100 focus-visible:opacity-100 group-focus-within/row:opacity-100";
    const counted = branch ? subtree(n).filter((x) => matched.has(x) && x.leaf) : [];
    const row = (
      <TableRow key={n.id} data-id={n.id} className={cn("group/row", branch && "font-semibold", depth === 0 && "border-t-2 bg-muted font-bold",
        n.id === added && "bg-emerald-100 hover:bg-emerald-100 dark:bg-emerald-950 dark:hover:bg-emerald-950")}>
        <TableCell className="min-w-72 align-top whitespace-normal" style={{ paddingLeft: 8 + depth * 22 }}>
          <div className="flex items-start gap-1.5">
            {branch ? (
              <Button variant="ghost" size="icon-xs" disabled={forcedOpen} aria-expanded={isOpen} aria-label={`${isOpen ? "Close" : "Open"} ${n.name}`} onClick={() => toggle(n.id)}><Chevron /></Button>
            ) : <span className="w-6 shrink-0" />}
            <span className="mt-1 text-[11px] font-normal text-muted-foreground tabular-nums">{n.id}</span>
            {milestone && <DiamondIcon className="mt-1.5 size-3 shrink-0 fill-amber-500 text-amber-600" aria-label="Milestone" />}
            <span className="min-w-0 has-[input]:flex-1"><EditableCell {...field(n, "name", "Description")} required>{n.name}</EditableCell></span>
            {canEdit && n.leaf && (
              <Button variant="ghost" size="icon-xs" className={cn("shrink-0 text-muted-foreground", !n.locked && reveal)} aria-pressed={n.locked} title={n.locked ? "Dates are locked; click to unlock" : "Lock the dates so dragging can't move them"}
                aria-label={`${n.locked ? "Unlock" : "Lock"} dates of ${n.id} ${n.name}`} onClick={() => saveChanges(n, { locked: !n.locked }, { locked: n.locked })}>{n.locked ? <LockIcon /> : <LockOpenIcon />}</Button>
            )}
            {canEdit && (
              <Button variant="outline" size="icon-xs" className={cn("shrink-0 text-muted-foreground", reveal)} title={`Add a step under ${n.id} ${n.name}`} aria-label={`New step under ${n.id} ${n.name}`} onClick={() => open("create", n)}><PlusIcon /></Button>
            )}
          </div>
        </TableCell>
        <TableCell className="min-w-28 align-top">
          <MultiPick label={`Owner of ${n.id} ${n.name}`} values={people(n.owner)} options={peopleOptions} otherLabel="Someone else" disabled={!canEdit} saving={"owner" in waiting}
            onDone={(next) => saveChanges(n, { owner: next.join(", ") }, { owner: n.owner })}>{"owner" in waiting ? waiting.owner.value : n.owner}</MultiPick>
        </TableCell>
        <TableCell className="align-top tabular-nums">
          {branch ? day(n.rolledStart) : <EditableCell {...field(n, "start", milestone ? "Date" : "Start", "date")}>{day(n.start)}</EditableCell>}
        </TableCell>
        <TableCell className="align-top tabular-nums">
          {branch ? day(n.rolledEnd) : milestone ? <span className="text-muted-foreground">—</span> : <EditableCell {...field(n, "end", "End", "date")} className={late ? "text-amber-700 dark:text-amber-300" : ""}>{day(n.end)}</EditableCell>}
        </TableCell>
        <TableCell className="min-w-28 align-top whitespace-normal">
          {branch ? "" : (
            <MultiPick label={`Depends on of ${n.id} ${n.name}`} values={n.dependsOn} options={stepOptions.filter((o) => o.value !== n.id)} disabled={!canEdit} saving={"dependsOn" in waiting}
              onDone={(next) => saveChanges(n, { dependsOn: next }, { dependsOn: n.dependsOn })}>
              <span title={n.dependsOn.map((d) => tree.byId.get(d) ? `${d} ${tree.byId.get(d).name}` : d).join("\n")}>{"dependsOn" in waiting ? String(waiting.dependsOn.value) : n.dependsOn.join(", ")}</span>
            </MultiPick>
          )}
        </TableCell>
        <TableCell className="align-top">
          {branch
            ? <><StatusBadge status={n.rolledStatus} /><Note>{counted.filter((x) => x.status === "Done").length} of {counted.length} done</Note></>
            : canEdit
              ? <StatusSelect item={n} value={"status" in waiting ? waiting.status.value : n.status} options={data.options?.status ?? []} saving={"status" in waiting} onChange={(status) => saveChanges(n, { status }, { status: n.status })} />
              : <StatusBadge status={n.status} />}
        </TableCell>
        <TableCell className="min-w-40 max-w-md align-top whitespace-normal font-normal"><EditableCell {...field(n, "notes", "Notes")}>{n.notes}</EditableCell></TableCell>
        {canEdit && (
          <TableCell className={cn("sticky right-0 z-10 w-10 px-1 align-top", depth === 0 ? "bg-muted" : "bg-background")}>
            <Button variant="ghost" size="icon-xs" className={cn("text-muted-foreground", reveal)} disabled={Object.keys(waiting).length > 0} title="All fields" aria-label={`All fields of ${n.id} ${n.name}`} onClick={() => open("update", n)}><PencilIcon /></Button>
          </TableCell>
        )}
      </TableRow>
    );
    return [row, ...(isOpen ? n.children.flatMap((c) => rows(c, depth + 1)) : [])];
  };
  const body = tree.roots.flatMap((n) => rows(n, 0));

  return (
    <main className="px-5 pt-7 pb-16">
      <PageHeader title="Haav fabrication process" current="Process">
        {stale
          ? <span className="rounded-md bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-950 dark:text-amber-300">{stale}</span>
          : data && `Read ${when(data.syncedAt)}`}
      </PageHeader>

      {totals && (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2.5">
          <Tile value={current ? `${current.id} ${current.name}` : "All done"} label={current ? `Current phase, ${current.doneBelow} of ${current.stepsBelow} steps done` : "Every phase is done"} />
          <Tile value={`${totals.done} of ${totals.steps}`} label="Steps done" warning={totals.blocked ? `${totals.blocked} blocked` : ""} />
          <Tile value={nextUp ? nextUp.name : "—"} label={nextUp ? `Next up, ${day(nextUp.start)}${nextUp.owner ? `, ${nextUp.owner}` : ""}` : "Nothing scheduled"} />
          <Tile value={totals.finish ? day(totals.finish) : "—"} label="Last step ends" warning={totals.overdue ? `${totals.overdue} past due` : ""} />
          <Tile value={String(totals.unassigned)} label="Steps with no owner" warning={totals.unscheduled ? `${totals.unscheduled} with no dates` : ""} />
        </div>
      )}

      {data && (
        <Card className={full ? "fixed inset-0 z-50 flex flex-col gap-0 rounded-none border-0 py-0" : "mt-5 gap-0 overflow-hidden py-0"} role={full ? "dialog" : undefined} aria-modal={full || undefined} aria-label={full ? "Schedule chart, full screen" : undefined}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
            <span className="font-semibold">Schedule</span>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {canEdit && chartOpen && <span className="hidden lg:inline">Drag a bar or a diamond to move it (locked ones stay put); double-click to edit</span>}
              {chartOpen && (
                <label className="flex cursor-pointer items-center gap-1.5 text-foreground">
                  <Checkbox checked={showLinks} onCheckedChange={(c) => { const on = c === true; setShowLinks(on); localStorage.setItem("haav-process-links", on ? "shown" : "hidden"); }} aria-label="Show dependency arrows" />Arrows
                </label>
              )}
              {chartOpen && (
                <Select value={groupBy} onValueChange={(v) => { setGroupBy(v); localStorage.setItem("haav-process-group", v); }}>
                  <SelectTrigger size="sm" aria-label="Group chart by" className="w-32"><SelectValue /></SelectTrigger>
                  <SelectContent position="popper"><SelectItem value="phase">By phase</SelectItem><SelectItem value="person">By person</SelectItem></SelectContent>
                </Select>
              )}
              {chartOpen && (
                <Select value={viewMode} onValueChange={setViewMode}>
                  <SelectTrigger size="sm" aria-label="Chart scale" className="w-28"><SelectValue /></SelectTrigger>
                  <SelectContent position="popper">{["Day", "Week", "Month"].map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}</SelectContent>
                </Select>
              )}
              {chartOpen && (
                <Button variant="outline" size="sm" aria-pressed={full} onClick={() => setFull((f) => !f)}>
                  {full ? <><MinimizeIcon />Exit full screen</> : <><MaximizeIcon />Full screen</>}
                </Button>
              )}
              {!full && (
                <Button variant="outline" size="sm" aria-pressed={!chartOpen} onClick={() => setChartOpen((o) => { localStorage.setItem("haav-process-chart", o ? "hidden" : "shown"); return !o; })}>
                  {chartOpen ? <><EyeOffIcon />Hide chart</> : <><EyeIcon />Show chart</>}
                </Button>
              )}
            </div>
          </div>
          {!chartOpen ? null : tree.nodes.some((s) => s.rolledStart && s.rolledEnd)
            ? <GanttChart steps={tree.nodes} viewMode={viewMode} canEdit={canEdit} fill={full} groupBy={groupBy} showLinks={showLinks}
                onDates={(s, start, end) => saveChanges(s, { start, end }, { start: s.start, end: s.end })} onOpen={(s) => open("update", tree.byId.get(s.id) ?? s)} />
            : <p className="px-4 py-6 text-muted-foreground">No step has dates yet. Add start and end dates to see the schedule.</p>}
          {unscheduled.length > 0 && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Not on the chart (no dates): {unscheduled.map((s) => `${s.id} ${s.name}`).join(", ")}</p>}
        </Card>
      )}

      <div className="sticky top-0 z-30 -mx-5 mt-5 flex flex-wrap items-center gap-2 bg-background px-5 py-2">
        <Input type="search" className="min-w-44 flex-1" placeholder="Search steps, owners, notes" aria-label="Search" value={filters.q} onChange={(e) => setFilter("q")(e.target.value)} />
        <Filter label="Phase" all="All phases" value={filters.section} onChange={setFilter("section")} options={phases} className="w-60" />
        <Filter label="Owner" all="All owners" value={filters.owner} onChange={setFilter("owner")} options={owners.map((o) => [o, o])} className="w-44" />
        <Filter label="Status" all="All statuses" value={filters.status} onChange={setFilter("status")} options={statuses} className="w-40" />
        <Button variant="outline" onClick={() => setClosed(new Set())}>Expand all</Button>
        <Button variant="outline" onClick={() => setClosed(new Set(tree.nodes.filter((n) => !n.leaf).map((n) => n.id)))}>Collapse all</Button>
        {canEdit && <Button onClick={() => open("create", null)}><PlusIcon />Add step</Button>}
        {problem && (
          <div role="alert" className="flex basis-full flex-wrap items-center justify-between gap-3 rounded-md bg-amber-100 px-3 py-1.5 text-amber-900 dark:bg-amber-950 dark:text-amber-300">
            <span>{problem}</span><Button variant="ghost" size="xs" onClick={() => setProblem("")}>Dismiss</Button>
          </div>
        )}
      </div>

      {data && (
        <Table containerClassName="overflow-x-visible">
          <TableHeader className="sticky top-[52px] z-20 bg-background [&_th]:shadow-[inset_0_-1px_0_0_var(--color-border)] [&_tr]:border-0">
            <TableRow className="hover:bg-background">
              <TableHead>Phase / step</TableHead><TableHead>Owner</TableHead><TableHead>Start</TableHead><TableHead>End</TableHead>
              <TableHead>Depends on</TableHead><TableHead>Status</TableHead><TableHead>Notes</TableHead>
              {canEdit && <TableHead className="sticky right-0 w-10 bg-background px-1"><span className="sr-only">All fields</span></TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>{body.length ? body : <TableRow><TableCell colSpan={8}>No steps match.</TableCell></TableRow>}</TableBody>
        </Table>
      )}

      {form && <StepDialog key={form.key} mode={form.mode} node={form.node} roots={tree.roots} byId={tree.byId} options={data.options} onClose={() => setForm(null)}
        onSaved={async ({ createdId, parentId }) => {
          if (createdId) { setClosed((c) => { const next = new Set(c); for (const n of lineage(tree.byId.get(parentId))) next.delete(n.id); return next; }); setAdded(createdId); }
          await reload();
        }} onDelete={(n) => { setForm(null); setDoomed(n); }} />}
      {doomed && <DeleteStepDialog node={doomed} nodes={tree.nodes} onClose={() => setDoomed(null)} onDeleted={reload} />}
    </main>
  );
}
