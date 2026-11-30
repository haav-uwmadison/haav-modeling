"use client";

// The bridge to the Python model. One web worker per tab (public/py/worker.js) runs the haav package under
// Pyodide; `callPy(fn, args)` sends it a call and resolves with the JSON result, `usePy` wraps that for a
// page: the latest inputs win, and the previous result stays on screen while the next one computes.
import { useEffect, useState, useSyncExternalStore } from "react";

let worker = null, seq = 0, inflight = null;
const queue = [];
const status = { state: "idle", version: null, python: null, error: null, ms: 0, lastMs: 0 };
const listeners = new Set();
const notify = () => listeners.forEach((cb) => cb());

class Superseded extends Error {}

function pump() {
  if (inflight || !queue.length) return;
  inflight = queue.shift();
  worker.postMessage({ id: inflight.id, fn: inflight.fn, args: inflight.args });
}

export function startPy() {
  if (worker || typeof window === "undefined") return worker;
  worker = new Worker("/py/worker.js", { type: "module" });
  status.state = "loading"; notify();
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === "ready") { Object.assign(status, { state: "ready", version: m.version, python: m.python, ms: m.ms }); notify(); return; }
    if (m.type === "fatal") { Object.assign(status, { state: "error", error: m.error }); notify(); return; }
    if (!inflight || m.id !== inflight.id) return;
    if (m.type === "progress") { inflight.onProgress?.(m.frac); return; }
    const call = inflight; inflight = null;
    if (m.type === "result") { status.lastMs = m.ms; call.resolve(m.result); } else call.reject(new Error(m.error));
    pump();
  };
  worker.onerror = (e) => { Object.assign(status, { state: "error", error: e.message || "worker failed" }); notify(); };
  return worker;
}

// Run one Python page function. A call still waiting in the queue for the same fn is replaced by the new one.
export function callPy(fn, args, onProgress) {
  startPy();
  return new Promise((resolve, reject) => {
    const i = queue.findIndex((q) => q.fn === fn);
    if (i >= 0) { queue[i].reject(new Superseded()); queue.splice(i, 1); }
    queue.push({ id: ++seq, fn, args, resolve, reject, onProgress });
    pump();
  });
}

const subscribe = (cb) => { listeners.add(cb); return () => listeners.delete(cb); };
const snapshot = () => status.state + "|" + (status.version || "") + "|" + (status.python || "") + "|" + (status.error || "");
export function usePyStatus() {
  useSyncExternalStore(subscribe, snapshot, () => "idle|||");
  return status;
}

// The result of a Python page function for these inputs: { r, busy, error }. r is the last result (null before the
// first one) and stays on screen while the next computes; busy says the result on screen is for older inputs.
export function usePy(fn, args, enabled = true) {
  const key = JSON.stringify(args);
  const [out, setOut] = useState({ r: null, key: null, error: null });
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    callPy(fn, JSON.parse(key))
      .then((r) => { if (alive) setOut({ r, key, error: null }); })
      .catch((e) => { if (alive && !(e instanceof Superseded)) setOut({ r: null, key, error: String(e) }); });
    return () => { alive = false; };
  }, [fn, key, enabled]);
  return { r: out.r, busy: enabled && out.key !== key, error: out.error };
}
