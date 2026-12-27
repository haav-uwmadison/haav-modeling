import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const TONES = {
  Received: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300 dark:hover:bg-emerald-900",
  Ordered: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300 dark:hover:bg-amber-900",
  Fabricated: "bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-300 dark:hover:bg-sky-900",
  "Purchase from Makerspace": "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-300 dark:hover:bg-violet-900",
  Done: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300 dark:hover:bg-emerald-900",
  "In progress": "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300 dark:hover:bg-amber-900",
  Blocked: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-300 dark:hover:bg-red-900",
};
const tone = (status) => TONES[status] ?? "bg-muted text-muted-foreground dark:bg-muted dark:hover:bg-accent";
// A status picker with no colour of its own (Not started, Not ordered, blank) is just text and a chevron, so the rows that have
// moved on are the ones that stand out; a grey pill on every row of a plan that hasn't started is noise.
const quiet = (status) => TONES[status] ?? "bg-transparent text-muted-foreground hover:bg-accent dark:bg-transparent dark:hover:bg-accent";

export function StatusBadge({ status }) {
  return status ? <Badge className={cn("border-transparent font-medium", tone(status))}>{status}</Badge> : null;
}

/** The sheet's status list; picking one saves it. */
export function StatusSelect({ item, value, options, saving, onChange, placeholder = "Set status", className }) {
  const choices = [...new Set([...options, value].filter(Boolean))];
  return (
    <Select value={value || ""} onValueChange={onChange} disabled={saving}>
      <SelectTrigger size="sm" aria-label={`Status of ${item.id} ${item.name}`}
        className={cn("w-32 justify-between rounded-full border-transparent px-2.5 text-xs font-medium shadow-none data-[size=sm]:h-7", quiet(value), className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent position="popper">
        {choices.map((status) => <SelectItem key={status} value={status}>{status}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}
