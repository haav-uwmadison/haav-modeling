// What a data page shows when the live read fails. The made-up sample files (marked `sample: true`) may appear only in
// local development and previews, and say so; on the live site they never do. A saved copy that isn't marked a sample
// is a real one (the last good answer this browser saw, or a real fallback file added at deploy time).

/** Where the build is running: "development", "preview", "production", or "" when unknown (treated as production). */
export const SAMPLE_OK = ["development", "preview"];

/**
 * `saved` is the fallback copy or null. Returns { state, data, message }:
 *   "saved"  a real saved copy, shown with a warning;
 *   "sample" made-up data, shown labelled, only outside production;
 *   "error"  nothing trustworthy to show.
 */
export function chooseFallback(saved, env, what = "the data") {
  if (!saved) return { state: "error", data: null, message: `Can't read ${what} right now.` };
  if (saved.sample) {
    if (SAMPLE_OK.includes(env)) return { state: "sample", data: saved, message: "Sample data. This is not the real plan." };
    return { state: "error", data: null, message: `Can't read ${what} right now.` };
  }
  return { state: "saved", data: saved, message: "" };
}

/** A label for a page served from a database that isn't the live one. `environment` comes from the API. */
export const environmentNote = (environment) => (SAMPLE_OK.includes(environment) ? `${environment === "preview" ? "Preview" : "Local"} database: not the live plan.` : "");
