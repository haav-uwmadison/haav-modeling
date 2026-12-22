import { cn } from "cn";
import { PackageIcon, TriangleAlertIcon } from "lucide-react";
import { Popover } from "radix-ui";
import PartLine from "@/components/PartLine";
import { Button } from "@/components/ui/button";
import { daysBetween } from "@/lib/plan";
import { useState } from "react";

const TONE = {
  ready: "bg-emerald-100 text-emerald-900",
  waiting: "bg-amber-100 text-amber-900",
  short: "bg-red-50 text-red-800 ring-1 ring-red-200",
  unknown: "bg-muted text-muted-foreground",
};

/** When the step starts, in words: "is late", "started 3 days ago", "starts today", "starts in 5 days". */
export function whenText(step, r, now) {
  if (r.late) return "is late";
  if (!step.start) return "";
  const gap = daysBetween(now, step.start);
  return gap < 0 ? `started ${-gap} day${gap === -1 ? "" : "s"} ago` : gap === 0 ? "starts today" : `starts in ${gap} day${gap === 1 ? "" : "s"}`;
}

/** A sentence for the chip's title and screen readers. */
export function readinessSentence(step, r, now) {
  const when = r.alert ? whenText(step, r, now) : "";
  return `Parts: ${r.label}${r.detail ? ` (${r.detail})` : ""}${when ? `. This step ${when}` : ""}`;
}

/**
 * The step's parts at a glance, "2/3" with an icon, coloured by how ready they are; red with a warning mark when the step
 * is starting soon (or late) and a part isn't ordered. Click or tap for the parts and their statuses.
 */
export default function PartsChip({ step, r, now, canEdit, onEdit }) {
  const sentence = readinessSentence(step, r, now);
  const quiet = step.status === "Done";  // finished work: a plain grey sign, never a warning
  const [open, setOpen] = useState(false);
  const when = whenText(step, r, now);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" data-testid="parts-chip" data-level={r.level} data-alert={r.alert ? "1" : undefined} title={sentence} aria-label={`${sentence}. Show the parts of ${step.id} ${step.name}`}
          onClick={(e) => e.stopPropagation()}
          className={cn("inline-flex h-5 shrink-0 cursor-pointer items-center gap-0.5 rounded-full px-1.5 text-[11px] font-medium tabular-nums [@media(hover:none)]:h-7",
            quiet ? TONE.unknown : TONE[r.level], r.alert && "bg-red-600 text-white ring-0")}>
          {r.alert ? <TriangleAlertIcon className="size-3" /> : <PackageIcon className="size-3" />}
          {r.level === "unknown" && !r.here ? "?" : `${r.here}/${r.total}`}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={4} collisionPadding={8} aria-label={`Parts for ${step.id} ${step.name}`}
          className="z-50 w-80 max-w-[calc(100vw-1rem)] rounded-md border bg-popover p-2 text-sm text-popover-foreground shadow-md outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0">
          <div className="px-1 pb-1">
            <div className="font-semibold">{r.label}</div>
            <div className="text-xs text-muted-foreground">{step.id} {step.name}{r.detail ? ` · ${r.detail}` : ""}</div>
            {r.alert && <div className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-800">This step {when || "starts soon"}, and a part isn't ordered yet.</div>}
          </div>
          <ul className="max-h-72 divide-y overflow-y-auto px-1">{r.parts.map((p) => <PartLine key={p.link.id} r={p} />)}</ul>
          {canEdit && <div className="mt-1 flex justify-end border-t pt-1.5"><Button type="button" size="xs" variant="outline" onClick={() => { setOpen(false); onEdit(); }}>Edit parts</Button></div>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
