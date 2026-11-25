"use client";

// The inputs of every tab, kept in memory while you move between tabs, and saved/loaded as one setup
// by the control in the header. Pages write their inputs here on every change and read them on mount;
// loading a setup bumps `loaded`, which remounts the pages so they pick the new inputs up.
import { useSyncExternalStore } from "react";

const state = { motor: null, shaft: null, hull: null, cooling: null };
let loaded = 0;
const listeners = new Set();
const subscribe = (cb) => { listeners.add(cb); return () => listeners.delete(cb); };

export function setPage(key, data) { state[key] = data; }
export function getPage(key) { return state[key]; }
export function snapshot() { return JSON.parse(JSON.stringify(state)); }
export function load(snap) {
  for (const k of Object.keys(state)) state[k] = snap?.[k] ?? null;
  loaded += 1;
  listeners.forEach((cb) => cb());
}
export function useLoaded() { return useSyncExternalStore(subscribe, () => loaded, () => 0); }
