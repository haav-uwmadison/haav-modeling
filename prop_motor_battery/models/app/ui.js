"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import VERSIONS from "@/lib/versions.json";

// Shared inputs, tables and SVG chart frame for the pages under app/.

const fmt = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : "–");
const signed = (x, d = 1) => `${x >= 0 ? "+" : ""}${fmt(x, d)}`;

function Frame({ W, H, pad, xr, yr, xt, yt, xl, yl, children }) {
  const x = (v) => pad.l + ((v - xr[0]) / (xr[1] - xr[0])) * (W - pad.l - pad.r);
  const y = (v) => H - pad.b - ((v - yr[0]) / (yr[1] - yr[0])) * (H - pad.t - pad.b);
  const my = (pad.t + H - pad.b) / 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`}>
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

function Field({ id, label, sub, v, set, step, min, max, slider }) {
  const onNum = (e) => set(id, e.target.value === "" ? "" : Number(e.target.value));
  return (
    <>
      <div className="row">
        <label htmlFor={id}>{label}{sub && <small>{sub}</small>}</label>
        <input id={id} type="number" value={v[id]} step={step} onChange={onNum} />
      </div>
      {slider && <input type="range" aria-label={`${label} slider`} min={slider[0]} max={slider[1]} step={slider[2] ?? step} value={v[id]} onChange={onNum} />}
    </>
  );
}
// a value with the arithmetic behind it on hover (or keyboard focus)
function Calc({ tip, children, below }) {
  if (!tip) return children;
  return <span className="calc" tabIndex={0}>{children}<span className={`tip${below ? " below" : ""}`}>{tip}</span></span>;
}

// rows: [label, value]; calcs: { label: "the arithmetic" } shown on hover of that row's value
function Table({ rows, calcs }) {
  return <table><tbody>{rows.map(([k, val]) => <tr key={k}><th>{k}</th><td className="n"><Calc tip={calcs?.[k]}>{val}</Calc></td></tr>)}</tbody></table>;
}

// ---- saved simulations: named snapshots in the browser's localStorage, one list per page ----

const listeners = new Set();
function readSaved(key) { try { return JSON.parse(window.localStorage.getItem(key) || "[]"); } catch { return []; } }
const subscribe = (cb) => { listeners.add(cb); window.addEventListener("storage", cb); return () => { listeners.delete(cb); window.removeEventListener("storage", cb); }; };

function SavedSims({ storageKey, snapshot, onLoad, compact }) {
  // read through useSyncExternalStore so the server renders an empty list and the browser fills it in without a setState-in-effect
  const raw = useSyncExternalStore(subscribe, () => window.localStorage.getItem(storageKey) || "[]", () => "[]");
  const list = useMemo(() => { try { return JSON.parse(raw); } catch { return []; } }, [raw]);
  const [nameRaw, setName] = useState(null);
  const [selectedRaw, setSelected] = useState(null);
  const [open, setOpen] = useState(false);
  const defaultKey = `${storageKey}:default`;
  const dflt = useSyncExternalStore(subscribe, () => window.localStorage.getItem(defaultKey) || "", () => "");
  const write = (next) => { window.localStorage.setItem(storageKey, JSON.stringify(next)); listeners.forEach((cb) => cb()); };
  const setDefault = (n) => { if (n) window.localStorage.setItem(defaultKey, n); else window.localStorage.removeItem(defaultKey); listeners.forEach((cb) => cb()); };
  // on first load in the browser, start from the default setup if one is set
  useEffect(() => {
    const n = window.localStorage.getItem(defaultKey);
    const e = n && readSaved(storageKey).find((x) => x.name === n);
    if (e) onLoad(e.data);
  }, [storageKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // click anywhere else closes the menu
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (!e.target.closest?.(".setups")) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const selected = selectedRaw ?? (dflt || "");
  const name = nameRaw ?? "";
  const save = () => {
    const n = name.trim(); if (!n) return;
    const entry = { name: n, savedAt: new Date().toISOString(), data: snapshot() };
    write([...list.filter((e) => e.name !== n), entry].sort((a, b) => a.name.localeCompare(b.name)));
    setSelected(n); setName("");
  };
  const load = (n) => { setSelected(n); const e = list.find((x) => x.name === n); if (e) onLoad(e.data); setOpen(false); };
  const del = (n) => { write(list.filter((e) => e.name !== n)); if (dflt === n) setDefault(""); if (selected === n) setSelected(""); };
  const exists = list.some((e) => e.name === name.trim());

  if (compact) {
    return (
      <div className="setups">
        <button className={`setups-btn${open ? " on" : ""}`} onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
          {selected ? <>{dflt === selected && <span className="star">★</span>}{selected}</> : "Setups"}<span className="chev">▾</span>
        </button>
        {open && (
          <div className="setups-menu" role="menu">
            {list.length === 0 && <div className="setups-empty">Nothing saved yet. Name the current inputs below.</div>}
            {list.map((e) => (
              <div key={e.name} className={`setups-row${e.name === selected ? " on" : ""}`}>
                <button className="setups-load" onClick={() => load(e.name)}>{e.name}</button>
                <button className={`icon${e.name === dflt ? " on" : ""}`} title={e.name === dflt ? "Default: loads on open" : "Make default"} onClick={() => setDefault(e.name === dflt ? "" : e.name)}>★</button>
                <button className="icon" title="Delete" onClick={() => del(e.name)}>×</button>
              </div>
            ))}
            <div className="setups-save">
              <input type="text" placeholder="save current as…" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} autoFocus />
              <button className="primary small" onClick={save} disabled={!name.trim()}>{exists ? "Overwrite" : "Save"}</button>
            </div>
          </div>
        )}
      </div>
    );
  }
  return (
    <fieldset className="saved">
      <legend>Saved setups</legend>
      {list.length > 0 && (
        <div className="saved-pick">
          <select aria-label="saved simulations" value={selected} onChange={(e) => load(e.target.value)}>
            <option value="">Load a saved setup…</option>
            {list.map((e) => <option key={e.name} value={e.name}>{e.name === dflt ? "★ " : ""}{e.name}</option>)}
          </select>
        </div>
      )}
      <div className="saved-name">
        <input type="text" placeholder="name to save the current inputs" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
        <button className="primary small" onClick={save} disabled={!name.trim()}>{exists ? "Overwrite" : "Save"}</button>
      </div>
    </fieldset>
  );
}

// version badge for a model (tab); hover lists its changes
function ModelVersion({ model, below }) {
  const m = VERSIONS.models[model];
  if (!m) return null;
  const tip = m.log.map((e) => `${e.v.padEnd(7)} ${e.date}  ${e.note}`).join("\n");
  return <Calc tip={tip} below={below}><span className="ver">{model} model v{m.version}</span></Calc>;
}

export { fmt, signed, Field, Frame, pathD, Label, Table, Calc, SavedSims, ModelVersion, VERSIONS };
