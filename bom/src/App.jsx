import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlusIcon } from "lucide-react";
import BomTable from "@/components/BomTable";
import DeleteDialog from "@/components/DeleteDialog";
import ItemDialog from "@/components/ItemDialog";
import LoadError from "@/components/LoadError";
import PageHeader from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { buildTree, filterTree, getJson, lineage, money, pounds, send, when } from "@/lib/bom";
import { indexBom, stepsNeeding } from "@/lib/parts";
import useSheet from "@/lib/useSheet";

const ALL = "__all";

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

export default function App() {
  const { data, stale, setStale, load, failed } = useSheet("/api/bom", "/bom.json", "the spreadsheet");
  const [filters, setFilters] = useState({ q: "", section: "", status: "", missing: false });
  const [closed, setClosed] = useState(() => new Set());
  const [editEnabled, setEditEnabled] = useState(false);
  const [form, setForm] = useState(null);      // { mode, node, key } while the item form is up
  const [doomed, setDoomed] = useState(null);  // the item waiting for a delete confirmation
  const [pending, setPending] = useState({});  // in-place changes being saved: { id: { field: { value, ticket } } }
  const queues = useRef({});  // one chain of saves per row, so a second change waits for the first
  const tickets = useRef(0);
  const [problem, setProblem] = useState("");
  const [added, setAdded] = useState("");
  const busy = useRef(false);
  busy.current = Boolean(form || doomed);

  const [plan, setPlan] = useState([]);  // the process page's steps, for "needed by" (empty if the plan can't be read)
  const loadPlan = useCallback(() => getJson("/api/plan").then((r) => setPlan(Array.isArray(r.steps) ? r.steps : []), () => setPlan([])), []);

  const tree = useMemo(() => buildTree(data?.items ?? []), [data?.items]);
  // Only a BOM read just now counts: a saved copy's names may be out of date.
  const needs = useMemo(() => stepsNeeding(plan, indexBom(data?.items, Boolean(data && !data.saved && !stale))), [plan, data, stale]);
  const filtered = useMemo(() => filterTree(tree.nodes, filters), [tree, filters]);
  const setFilter = (key) => (value) => setFilters((f) => ({ ...f, [key]: value }));
  const canEdit = Boolean(editEnabled && data && !data.saved);

  useEffect(() => {
    load(false);
    getJson("/api/edit").then((r) => setEditEnabled(r.enabled)).catch(() => {});
    loadPlan();
    // Keep up with edits made in the sheet or by someone else.
    const refresh = () => { if (document.visibilityState === "visible" && !busy.current) { load(false); loadPlan(); } };
    const timer = setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [load, loadPlan]);

  // A link from the process page (/?part=1.2.3) opens at that part and marks it for a few seconds.
  const wanted = useRef(new URLSearchParams(window.location.search).get("part") ?? "");
  useEffect(() => {
    const id = wanted.current;
    if (!id || !tree.byId.has(id)) return;
    wanted.current = "";
    setAdded(id);
  }, [tree]);

  useEffect(() => {
    if (!added || !tree.byId.has(added)) return;
    document.querySelector(`tr[data-id="${added}"]`)?.scrollIntoView({ block: "center" });
    const timer = setTimeout(() => setAdded(""), 5000);
    return () => clearTimeout(timer);
  }, [added, tree]);

  const reload = useCallback(async () => {
    if (!(await load(true))) setStale("Saved to the spreadsheet, but it couldn't be read back yet.");
  }, [load, setStale]);

  /** One field changed in place. `node` is the row as shown and `before` the value the editor started from. */
  function saveField(node, field, value, before) {
    const changes = { [field]: value };
    const expect = { [field]: before };
    // A restored link is looked up by name, so write it into the sheet when renaming.
    if (field === "name" && node.link) {
      changes.link = node.link;
      expect.link = node.link;
    }
    const expectName = field === "name" ? before : node.name;
    const ticket = ++tickets.current;
    setProblem("");
    setPending((p) => ({ ...p, [node.id]: { ...p[node.id], [field]: { value, ticket } } }));

    const save = async () => {
      try {
        await send({ action: "update", id: node.id, expectName, changes, expect });
        // The sheet's export can trail the write by a moment; keep showing the new value until it arrives.
        for (let attempt = 0; attempt < 4; attempt++) {
          const next = await load(true);
          if (next?.items.find((i) => i.id === node.id)?.[field] === value) break;
          await new Promise((done) => setTimeout(done, 1500));
        }
      } catch (e) {
        setProblem(`${node.id} ${node.name}: ${e.message}`);
        await load(true);
      }
      setPending(({ [node.id]: row = {}, ...rest }) => {
        const left = Object.fromEntries(Object.entries(row).filter(([, w]) => w.ticket !== ticket));
        return Object.keys(left).length ? { ...rest, [node.id]: left } : rest;
      });
    };
    queues.current[node.id] = (queues.current[node.id] ?? Promise.resolve()).then(save);
  }

  async function saved({ createdId, parentId }) {
    if (createdId) {
      setClosed((c) => {
        const next = new Set(c);
        for (const n of lineage(tree.byId.get(parentId))) next.delete(n.id);
        return next;
      });
      setAdded(createdId);
    }
    await reload();
  }

  const open = (mode, node) => setForm({ mode, node, key: Date.now() });
  const toggle = (id) => setClosed((c) => {
    const next = new Set(c);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  // Collapse all keeps the top two levels, so each section and its totals stay in view.
  const collapse = () => setClosed(new Set(tree.nodes.filter((n) => n.parent && n.children.length).map((n) => n.id)));

  const sections = tree.nodes.filter((n) => n.id.split(".").length === 2 || (!n.parent && n.id !== "1")).map((n) => [n.id, `${n.id} ${n.name}`]);
  const statuses = [...new Set(tree.nodes.filter((n) => n.leaf).map((n) => n.status))].sort().map((v) => [v || "-", v || "(blank)"]);
  const totals = data?.totals;

  return (
    <main className="px-5 pt-7 pb-16">
      <PageHeader title="Haav bill of materials" current="BOM">
        {stale && !failed
          ? <span className="rounded-md bg-amber-100 px-2 py-0.5 text-amber-900 dark:bg-amber-950 dark:text-amber-300">{stale}</span>
          : data && `MBOM tab, read from the team spreadsheet ${when(data.syncedAt)}`}
      </PageHeader>

      {failed && <LoadError message={stale} onRetry={() => load(true)} />}

      {totals && (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
          <Tile value={`${pounds(totals.boatWeight)} lb`} label="Boat weight listed"
            warning={totals.missingWeight ? `Incomplete: ${totals.missingWeight} on-boat parts have no weight` : ""} />
          <Tile value={money(totals.boatCost)} label="Cost of on-boat items" />
          <Tile value={money(totals.allCost)} label="Cost with tooling and ground station" warning={`${totals.unpriced} parts have no price or quantity`} />
          <Tile value={`${totals.received} of ${totals.parts}`} label="Parts received" />
        </div>
      )}

      <div className="mt-5 mb-2.5 flex flex-wrap items-center gap-2">
        <Input type="search" className="min-w-44 flex-1" placeholder="Search parts, suppliers, part numbers" aria-label="Search" value={filters.q} onChange={(e) => setFilter("q")(e.target.value)} />
        <Filter label="Section" all="All sections" value={filters.section} onChange={setFilter("section")} options={sections} className="w-64" />
        <Filter label="Status" all="All statuses" value={filters.status} onChange={setFilter("status")} options={statuses} className="w-36" />
        <div className="flex items-center gap-2 px-1">
          <Checkbox id="missing" checked={filters.missing} onCheckedChange={(v) => setFilter("missing")(v === true)} />
          <Label htmlFor="missing" className="font-normal">Missing weight only</Label>
        </div>
        <Button variant="outline" onClick={() => setClosed(new Set())}>Expand all</Button>
        <Button variant="outline" onClick={collapse}>Collapse all</Button>
        {canEdit && <Button onClick={() => open("create", null)}><PlusIcon />Add item</Button>}
      </div>

      {problem && (
        <div role="alert" className="mb-2 flex items-center justify-between gap-3 rounded-md bg-amber-100 px-3 py-2 text-amber-900 dark:bg-amber-950 dark:text-amber-300">
          <span>{problem}</span><Button variant="ghost" size="xs" onClick={() => setProblem("")}>Dismiss</Button>
        </div>
      )}

      {data && (
        <BomTable roots={tree.roots} needs={needs} filtered={filtered} closed={closed} onToggle={toggle} canEdit={canEdit} added={added}
          options={data.options ?? {}} pending={pending} onSave={saveField} onOpen={open} />
      )}

      {form && <ItemDialog key={form.key} mode={form.mode} node={form.node} roots={tree.roots} byId={tree.byId} options={data.options} onClose={() => setForm(null)} onSaved={saved}
        onDelete={(node) => { setForm(null); setDoomed(node); }} />}
      {doomed && <DeleteDialog node={doomed} onClose={() => setDoomed(null)} onDeleted={reload} />}
    </main>
  );
}
