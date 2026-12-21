import { useCallback, useRef, useState } from "react";
import { getJson, when } from "@/lib/bom";

/** The live sheet first; if it can't be read, what is already on screen or the copy saved at the last deploy. */
export default function useSheet(endpoint, fallback) {
  const [data, setData] = useState(null);
  const [stale, setStale] = useState("");
  const current = useRef(null);

  const keep = useCallback((next) => {
    current.current = next;
    setData(next);
  }, []);

  const load = useCallback(async (fresh) => {
    try {
      const next = await getJson(endpoint + (fresh ? `?t=${Date.now()}` : ""));
      const have = current.current;
      if (!have || have.saved || next.syncedAt >= have.syncedAt) {  // ignore an older cached answer
        keep(next);
        setStale("");
      }
      return current.current;
    } catch {
      try {
        if (!current.current) keep({ ...(await getJson(fallback)), saved: true });
        setStale(`Can't read the spreadsheet. Showing the copy from ${when(current.current.syncedAt)}.`);
      } catch (e) {
        setStale(`Could not load: ${e.message}`);
      }
      return null;
    }
  }, [endpoint, fallback, keep]);

  return { data, stale, setStale, load };
}
