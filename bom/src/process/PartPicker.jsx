import { useId, useMemo, useState } from "react";
import PartLine from "@/components/PartLine";
import { Input } from "@/components/ui/input";
import { resolvePart, searchParts, statusClass } from "@/lib/parts";

const TONE = { here: "text-emerald-800", coming: "text-amber-800", todo: "text-red-800", unknown: "text-muted-foreground" };

/**
 * The BOM parts a step needs: the chosen ones (each with its status, and a remove button), and a search over the BOM to add more.
 * `value` is the saved list of { id, name }; `onChange` gets the new list. Search needs the BOM to be readable; the chosen
 * parts are shown either way (as "unknown" while it can't be read).
 */
export default function PartPicker({ value, onChange, bom }) {
  const [query, setQuery] = useState("");
  const list = useId();
  const chosen = useMemo(() => new Set(value.map((p) => p.id)), [value]);
  const results = useMemo(() => (bom.ok ? searchParts(bom.items, query, chosen) : []), [bom, query, chosen]);
  const add = (item) => { onChange([...value, { id: item.id, name: item.name }]); setQuery(""); };
  const lines = value.map((link) => resolvePart(link, bom));

  return (
    <div className="grid gap-1.5" data-testid="part-picker">
      {lines.length > 0 && (
        <ul className="divide-y rounded-md border px-2" aria-label="Parts this step needs">
          {lines.map((r) => (
            <PartLine key={r.link.id} r={r} onRemove={() => onChange(value.filter((p) => p.id !== r.link.id))}
              onAccept={() => onChange(value.map((p) => (p.id === r.link.id ? { id: r.link.id, name: r.item.name } : p)))} />
          ))}
        </ul>
      )}
      <Input id="parts-search" type="search" role="combobox" aria-expanded={results.length > 0} aria-controls={list} aria-autocomplete="list" autoComplete="off"
        aria-label="Search the BOM for a part to add" placeholder={bom.ok ? "Search the BOM by name, number, supplier" : "The BOM can't be read right now"} disabled={!bom.ok}
        value={query} onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (results[0]) add(results[0]); } }} />
      {query.trim() && bom.ok && (
        <ul id={list} role="listbox" aria-label="BOM matches" className="max-h-48 overflow-y-auto rounded-md border">
          {results.length ? results.map((i) => (
            <li key={i.id} role="option" aria-selected="false">
              <button type="button" onClick={() => add(i)} className="flex min-h-9 w-full items-baseline gap-2 px-2 py-1 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none">
                <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{i.id}</span>
                <span className="min-w-0 flex-1 break-words">{i.name}{!i.leaf && <span className="ml-1 text-xs text-muted-foreground">(assembly)</span>}</span>
                {i.leaf && <span className={`shrink-0 text-xs ${TONE[statusClass(i.status)]}`}>{i.status || "no status"}</span>}
              </button>
            </li>
          )) : <li className="px-2 py-2 text-xs text-muted-foreground">No BOM item matches.</li>}
        </ul>
      )}
      {!bom.ok && <p className="text-xs text-amber-800">Adding needs the BOM, which can't be read right now. Parts already linked stay as they are.</p>}
    </div>
  );
}
