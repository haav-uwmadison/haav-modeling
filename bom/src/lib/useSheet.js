import { useCallback, useRef, useState } from "react";
import { getJson, when } from "@/lib/bom";
import { chooseFallback } from "@/lib/fallback";

const deployEnv = typeof __DEPLOY_ENV__ === "undefined" ? "" : __DEPLOY_ENV__;  // set at build time by vite.config.js
const lastKey = (endpoint) => `haav:last:${endpoint}`;
const remember = (endpoint, data) => { try { localStorage.setItem(lastKey(endpoint), JSON.stringify(data)); } catch { /* storage full or off: the copy is a convenience */ } };
const recall = (endpoint) => { try { return JSON.parse(localStorage.getItem(lastKey(endpoint))); } catch { return null; } };

/**
 * The live answer first. If it can't be read: what is already on screen, else the last good answer this browser saw
 * (real by construction), else the saved file shipped with the site. A shipped file marked `sample: true` is shown,
 * labelled, only in local development and previews; on the live site the page gets an error and no data instead.
 * `what` names the source in the messages ("the spreadsheet", "the plan").
 */
export default function useSheet(endpoint, fallback, what = "the data") {
  const [data, setData] = useState(null);
  const [stale, setStale] = useState("");
  const [failed, setFailed] = useState(false);  // nothing could be shown at all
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
        remember(endpoint, next);
        setStale("");
        setFailed(false);
      }
      return current.current;
    } catch (liveError) {
      if (current.current) {
        setStale(`Can't read ${what}. Showing the copy from ${when(current.current.syncedAt)}.`);
        return null;
      }
      const last = recall(endpoint);
      let choice;
      if (last && !last.sample) choice = { state: "saved", data: last };
      else choice = chooseFallback(await getJson(fallback).catch(() => null), deployEnv, what);
      if (choice.data) {
        keep({ ...choice.data, saved: true });
        setStale(choice.state === "sample" ? choice.message : `Can't read ${what}. Showing the copy from ${when(choice.data.syncedAt)}.`);
        setFailed(false);
      } else {
        setStale(choice.message || `Could not load ${what}: ${liveError.message}`);
        setFailed(true);
      }
      return null;
    }
  }, [endpoint, fallback, what, keep]);

  return { data, stale, setStale, load, failed };
}
