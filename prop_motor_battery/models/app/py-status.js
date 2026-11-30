"use client";

// Starts the Python worker as soon as any page opens and shows where it is in the header.
import { useEffect } from "react";
import { startPy, usePyStatus } from "@/lib/py";

export default function PyStatus() {
  const s = usePyStatus();
  useEffect(() => { startPy(); }, []);
  const text = s.state === "ready" ? `Python ${s.python} · haav ${s.version}` : s.state === "error" ? "Python failed to load" : "loading Python…";
  const title = s.state === "ready" ? `every number on the site is computed by the haav Python package, running in your browser (loaded in ${(s.ms / 1000).toFixed(1)} s)` : s.error || "fetching Pyodide and the haav package";
  return <span className={`py ${s.state}`} title={title}>{text}</span>;
}
