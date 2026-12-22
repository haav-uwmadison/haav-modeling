import { cn } from "cn";
import { ExternalLinkIcon, TriangleAlertIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

const TONE = {
  here: "bg-emerald-100 text-emerald-900",
  coming: "bg-amber-100 text-amber-900",
  todo: "bg-red-100 text-red-900",
  unknown: "bg-muted text-muted-foreground",
};

/** Why a link can't be trusted, in words for the team. `r` is resolvePart's answer. */
export function problemText(r) {
  const now = r.item;
  return {
    unreadable: "The BOM can't be read right now",
    missing: "No longer in the BOM",
    ambiguous: "Several BOM items share this name",
    renamed: now ? `Now called “${now.name}” in the BOM. Check it is the same part` : "",
    moved: now ? `Now item ${now.id} in the BOM` : "",
    "no status": "The BOM has no status for it yet",
  }[r.problem] ?? "";
}

/** The status pill: the sheet's own word for a part, "n of m parts here" for an assembly, a plain "unknown" when it can't be said. */
export function PartStatus({ r, className }) {
  const assembly = r.item && !r.item.leaf && r.state !== "unknown";
  const text = r.problem === "unreadable" ? "Unknown" : r.problem === "missing" || r.problem === "ambiguous" ? "Not found" : r.problem === "renamed" ? "Check" : assembly ? `${r.here} of ${r.total} parts here` : r.status || "No status";
  return <span className={cn("inline-flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap", TONE[r.state] ?? TONE.unknown, className)} data-state={r.state}>{text}</span>;
}

/**
 * One linked part: its status, number and name (as the BOM has them now), a note if the link needs a look, and a link to the
 * BOM. In the editor `onRemove` and `onAccept` (adopt the BOM's current name for the same number) are given.
 */
export default function PartLine({ r, onRemove, onAccept }) {
  const note = problemText(r);
  const shown = r.item && r.problem !== "renamed" ? r.item : null;
  const id = shown?.id ?? r.link.id;
  const name = shown?.name ?? r.link.name;
  return (
    <li className="flex items-start gap-2 py-1.5" data-part={r.link.id} data-state={r.state}>
      <PartStatus r={r} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{id}</span>
          <span className="min-w-0 break-words" title={name}>{name}</span>
        </div>
        {note && <div className="flex items-start gap-1 text-xs text-amber-800"><TriangleAlertIcon className="mt-px size-3 shrink-0" />{note}</div>}
      </div>
      {shown && !onRemove && <a className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 text-xs text-link underline" href={`/?part=${encodeURIComponent(shown.id)}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${id} ${name} in the BOM`}>BOM<ExternalLinkIcon className="size-3" /></a>}
      {onAccept && r.problem === "renamed" && r.item && <Button type="button" variant="outline" size="xs" onClick={onAccept} aria-label={`Use the BOM's name for ${r.link.id}`}>Use “{r.item.name}”</Button>}
      {onRemove && <Button type="button" variant="ghost" size="icon-xs" className="shrink-0 text-muted-foreground" onClick={onRemove} aria-label={`Remove ${id} ${name}`}><XIcon /></Button>}
    </li>
  );
}
