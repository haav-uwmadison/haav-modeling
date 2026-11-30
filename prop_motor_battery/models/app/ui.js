"use client";

// Shared inputs, tables, tooltips, the setups menu and the SVG chart frame, on shadcn/ui.
import { useEffect, useState, useSyncExternalStore } from "react";
import { Star, X, ChevronDown } from "lucide-react";
import VERSIONS from "@/lib/versions.json";
import { usePyStatus } from "@/lib/py";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Table as UITable, TableBody, TableCell, TableRow } from "@/components/ui/table";

const fmt = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : "–");
const signed = (x, d = 1) => `${x >= 0 ? "+" : ""}${fmt(x, d)}`;

// ---- chart frame: plain SVG from computed paths ----

function Frame({ W, H, pad, xr, yr, xt, yt, xl, yl, children }) {
  const x = (v) => pad.l + ((v - xr[0]) / (xr[1] - xr[0])) * (W - pad.l - pad.r);
  const y = (v) => H - pad.b - ((v - yr[0]) / (yr[1] - yr[0])) * (H - pad.t - pad.b);
  const my = (pad.t + H - pad.b) / 2;
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`}>
      {yt.map((v) => <g key={`y${v}`}><line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#f2f2f7" /><text x={pad.l - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill="#6e6e73">{v}</text></g>)}
      {xt.map((v) => <text key={`x${v}`} x={x(v)} y={H - pad.b + 16} textAnchor="middle" fontSize={11} fill="#6e6e73">{v}</text>)}
      <line x1={pad.l} x2={W - pad.r} y1={y(yt[0])} y2={y(yt[0])} stroke="#c7c7cc" />
      <text x={(pad.l + W - pad.r) / 2} y={H - 4} textAnchor="middle" fontSize={12} fill="#1d1d1f">{xl}</text>
      <text x={14} y={my} textAnchor="middle" fontSize={12} fill="#1d1d1f" transform={`rotate(-90 14 ${my})`}>{yl}</text>
      {children({ x, y })}
    </svg>
  );
}

const pathD = (pts, x, y) => pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join("");
const Label = ({ x, y, text, color, dx = 6, dy = 4, anchor = "start" }) => <text x={x + dx} y={y + dy} fontSize={11} fill={color} textAnchor={anchor} fontWeight={600}>{text}</text>;

// ---- inputs ----

function Field({ id, label, sub, v, set, step, slider }) {
  const onNum = (e) => set(id, e.target.value === "" ? "" : Number(e.target.value));
  const val = v[id];
  return (
    <>
      <div className="row">
        <label htmlFor={id}>{label}{sub && <small>{sub}</small>}</label>
        <Input id={id} type="number" value={val} step={step} onChange={onNum} className="h-8 bg-white text-right" />
      </div>
      {slider && <Slider className="slider" aria-label={`${label} slider`} min={slider[0]} max={slider[1]} step={slider[2] ?? step} value={[Number(val) || 0]} onValueChange={([x]) => set(id, x)} />}
    </>
  );
}

// a dropdown: options = [{ value, label }], value and onChange are strings
function Pick({ id, value, onChange, options, className, wide }) {
  return (
    <Select value={String(value)} onValueChange={onChange}>
      <SelectTrigger id={id} className={`h-8 w-full bg-white ${className || ""}`}><SelectValue /></SelectTrigger>
      <SelectContent className="max-h-80">{options.map((o) => <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>)}</SelectContent>
    </Select>
  );
}

// a value with the arithmetic behind it on hover (or keyboard focus)
function Calc({ tip, children, below }) {
  if (!tip) return children;
  return (
    <Tooltip>
      <TooltipTrigger asChild><span className="calc" tabIndex={0}>{children}</span></TooltipTrigger>
      <TooltipContent side={below ? "bottom" : "top"} align="end" className="tip bg-neutral-900 text-neutral-50 px-3 py-2 rounded-lg" arrowClassName="bg-neutral-900 fill-neutral-900">{tip}</TooltipContent>
    </Tooltip>
  );
}

// rows: [label, value]; calcs: { label: "the arithmetic" } shown on hover of that row's value
function Table({ rows, calcs }) {
  return (
    <UITable className="table-fixed text-[13.5px]">
      <TableBody>
        {rows.map(([k, val], i) => (
          <TableRow key={k} className={i === 0 ? "border-b" : ""}>
            <TableCell className={`w-[44%] py-1.5 px-2 whitespace-normal ${i === 0 ? "font-semibold text-foreground whitespace-nowrap" : "text-muted-foreground"}`}>{k}</TableCell>
            <TableCell className="n w-[56%] py-1.5 px-2 tabular-nums whitespace-normal"><Calc tip={calcs?.[k]}>{val}</Calc></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </UITable>
  );
}

// ---- saved setups: Postgres behind /api/setups, shared by everyone; the default-on-open is per browser ----

const listeners = new Set();
const subscribe = (cb) => { listeners.add(cb); window.addEventListener("storage", cb); return () => { listeners.delete(cb); window.removeEventListener("storage", cb); }; };

function SavedSims({ storageKey, snapshot, onLoad }) {
  const [list, setList] = useState([]);
  const [status, setStatus] = useState("loading"); // "loading" | "" | "saving" | error text
  const [name, setName] = useState("");
  const [selectedRaw, setSelected] = useState(null);
  const defaultKey = `${storageKey}:default`;
  const dflt = useSyncExternalStore(subscribe, () => window.localStorage.getItem(defaultKey) || "", () => "");
  const setDefault = (n) => { if (n) window.localStorage.setItem(defaultKey, n); else window.localStorage.removeItem(defaultKey); listeners.forEach((cb) => cb()); };
  const api = async (method, url, body) => {
    const r = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `${method} ${r.status}`);
    return r.json();
  };
  useEffect(() => {
    let alive = true;
    api("GET", "/api/setups").then((rows) => {
      if (!alive) return;
      setList(rows); setStatus("");
      const n = window.localStorage.getItem(defaultKey);
      const e = n && rows.find((x) => x.name === n);
      if (e) onLoad(e.data);
    }).catch((e) => alive && setStatus(e.message));
    return () => { alive = false; };
  }, [storageKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected = selectedRaw ?? (dflt || "");
  const save = async () => {
    const n = name.trim(); if (!n) return;
    setStatus("saving");
    try {
      const row = await api("PUT", "/api/setups", { name: n, data: snapshot() });
      setList((l) => [...l.filter((e) => e.name !== n), row].sort((a, b) => a.name.localeCompare(b.name)));
      setSelected(n); setName(""); setStatus("");
    } catch (e) { setStatus(e.message); }
  };
  const load = (n) => { setSelected(n); const e = list.find((x) => x.name === n); if (e) onLoad(e.data); };
  const del = async (n) => {
    try { await api("DELETE", `/api/setups?name=${encodeURIComponent(n)}`); } catch (e) { setStatus(e.message); return; }
    setList((l) => l.filter((e) => e.name !== n)); if (dflt === n) setDefault(""); if (selected === n) setSelected("");
  };
  const exists = list.some((e) => e.name === name.trim());
  const when = (iso) => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric" }); };
  const keep = (e) => e.preventDefault();   // keep the menu open for star / delete
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="ml-auto rounded-full">
          {selected ? <>{dflt === selected && <Star className="size-3 fill-primary text-primary" />}{selected}</> : "Setups"}<ChevronDown className="size-3.5 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-1.5">
        {status === "loading" && <div className="px-2 py-2 text-xs text-muted-foreground">loading…</div>}
        {status && status !== "loading" && status !== "saving" && <div className="px-2 py-2 text-xs text-destructive">{status}</div>}
        {!status && list.length === 0 && <div className="px-2 py-2 text-xs text-muted-foreground">Nothing saved yet. Name the current inputs below.</div>}
        {list.map((e) => (
          <DropdownMenuItem key={e.name} onSelect={() => load(e.name)} className={`flex items-center gap-1 pr-1 ${e.name === selected ? "bg-accent" : ""}`}>
            <span className="flex-1 truncate">{e.name}</span>
            <span className="text-[11px] text-muted-foreground">{when(e.updated_at)}</span>
            <Button variant="ghost" size="icon-xs" title={e.name === dflt ? "Default: loads on open (this browser)" : "Make default (this browser)"} onPointerDown={keep} onClick={(ev) => { ev.stopPropagation(); setDefault(e.name === dflt ? "" : e.name); }}><Star className={`size-3.5 ${e.name === dflt ? "fill-primary text-primary" : "text-muted-foreground"}`} /></Button>
            <Button variant="ghost" size="icon-xs" title="Delete for everyone" onPointerDown={keep} onClick={(ev) => { ev.stopPropagation(); del(e.name); }}><X className="size-3.5 text-muted-foreground" /></Button>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <div className="flex gap-1.5 p-1" onKeyDown={(e) => e.stopPropagation()}>
          <Input placeholder="save current as…" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} className="h-8 rounded-full" />
          <Button size="sm" className="rounded-full" onClick={save} disabled={!name.trim() || status === "saving"}>{status === "saving" ? "…" : exists ? "Overwrite" : "Save"}</Button>
        </div>
        <div className="px-2 pb-1 pt-1 text-center text-[11px] text-muted-foreground">shared with everyone who opens the site</div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// version badge for a model (tab); hover lists its changes
function ModelVersion({ model, below }) {
  const m = VERSIONS.models[model];
  if (!m) return null;
  const tip = m.log.map((e) => `${e.v.padEnd(7)} ${e.date}  ${e.note}`).join("\n");
  return <Calc tip={tip} below={below}><span className="ver">{model} model v{m.version}</span></Calc>;
}

// what a page shows before its first result: the Python model is still loading, or it failed
function Waiting({ error }) {
  const s = usePyStatus();
  if (error || s.state === "error") return <p className="note bad">The Python model could not run: {error || s.error}. Reload the page; if it keeps failing, the browser may be blocking web workers or the Pyodide download.</p>;
  if (s.state === "ready") return <p className="note">computing…</p>;
  return <p className="note">Loading the Python model into your browser (Pyodide, about 10 MB the first time, cached after)…</p>;
}

export { fmt, signed, Field, Pick, Frame, pathD, Label, Table, Calc, SavedSims, ModelVersion, VERSIONS, Button, Waiting };
