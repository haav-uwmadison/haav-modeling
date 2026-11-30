// The Python model, in the browser. A web worker loads Pyodide (CPython compiled to WebAssembly) from the CDN,
// writes the haav package (copied here by scripts/sync-python.mjs) into its file system, and answers calls
// of the form { id, fn, args } with { id, result } by running haav.api.call_json. The main thread never
// computes anything: every number on every page comes back from here.
const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs";

let api = null;
const ready = (async () => {
  const t0 = performance.now();
  const { loadPyodide } = await import(PYODIDE_URL);
  const pyodide = await loadPyodide();
  const manifest = await (await fetch("/py/manifest.json", { cache: "no-cache" })).json();
  for (const f of manifest.files) {
    const text = await (await fetch(`/py/haav/${f}?v=${manifest.version}`, { cache: "no-cache" })).text();
    const p = `/home/pyodide/haav/${f}`;
    pyodide.FS.mkdirTree(p.slice(0, p.lastIndexOf("/")));
    pyodide.FS.writeFile(p, text);
  }
  api = pyodide.pyimport("haav.api");
  const python = pyodide.runPython("import sys; '.'.join(map(str, sys.version_info[:3]))");
  postMessage({ type: "ready", version: manifest.version, python, files: manifest.files, ms: performance.now() - t0 });
})();
ready.catch((err) => postMessage({ type: "fatal", error: String(err) }));

onmessage = async (e) => {
  const { id, fn, args } = e.data;
  try {
    await ready;
    const t0 = performance.now();
    const progress = (frac) => postMessage({ type: "progress", id, frac });
    const json = api.call_json(fn, JSON.stringify(args), progress);
    postMessage({ type: "result", id, result: JSON.parse(json), ms: performance.now() - t0 });
  } catch (err) {
    postMessage({ type: "error", id, error: String(err) });
  }
};
