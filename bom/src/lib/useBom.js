import { useCallback, useMemo, useRef, useState } from "react";
import { getJson } from "@/lib/bom";
import { indexBom } from "@/lib/parts";

/**
 * The BOM for part statuses. Unlike the BOM page this never falls back to a saved or sample copy: a status from an old copy
 * could show a part as here when it isn't. If the sheet can't be read, `bom.ok` is false and every part reads "status unknown"
 * (the last names stay, so the list can still say which parts they are). `load(fresh)` re-reads; the caller sets the timer.
 */
export default function useBom() {
  const [read, setRead] = useState({ items: [], ok: false, loaded: false, syncedAt: "" });
  const newest = useRef("");

  const load = useCallback(async (fresh = false) => {
    try {
      const data = await getJson("/api/bom" + (fresh ? `?t=${Date.now()}` : ""));
      if (!Array.isArray(data?.items) || !data.items.length) throw new Error("The BOM answer had no items");
      if (data.syncedAt && data.syncedAt < newest.current) return;  // an older cached answer arriving late
      newest.current = data.syncedAt ?? "";
      setRead({ items: data.items, ok: true, loaded: true, syncedAt: data.syncedAt ?? "" });
    } catch {
      setRead((r) => ({ ...r, ok: false, loaded: true }));
    }
  }, []);

  const bom = useMemo(() => ({ ...indexBom(read.items, read.ok), loaded: read.loaded, syncedAt: read.syncedAt }), [read]);
  return { bom, load };
}
