import { useRef, useState } from "react";
import { cn } from "cn";
import { Popover } from "radix-ui";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

/**
 * A pick-several dropdown: the trigger shows the current choice; the popover lists checkboxes, grouped, with an
 * optional "other" box for a value not in the list. Closing the popover (Done, click away) saves if anything changed;
 * Escape cancels. `values` and `onDone(next, before)` use arrays, in the options' order.
 */
export default function MultiPick({ label, values, options, onDone, otherLabel, disabled, saving, className, children, placeholder = "—" }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState(values);
  const [other, setOther] = useState("");
  const cancelled = useRef(false);

  const groups = [...new Set(options.map((o) => o.group ?? ""))];
  const begin = () => { setPicked(values); setOther(""); cancelled.current = false; setOpen(true); };
  const finish = () => {
    setOpen(false);
    if (cancelled.current) return;
    const extra = other.trim();
    const next = [...options.filter((o) => picked.includes(o.value)).map((o) => o.value), ...picked.filter((v) => !options.some((o) => o.value === v)), ...(extra && !picked.includes(extra) ? [extra] : [])];
    if (JSON.stringify(next) !== JSON.stringify(values)) onDone(next, values);
  };
  const toggle = (v) => (checked) => setPicked((p) => (checked ? [...new Set([...p, v])] : p.filter((x) => x !== v)));
  const empty = children === null || children === undefined || children === false || children === "";

  if (disabled) return <span className={className}>{children}</span>;
  return (
    <Popover.Root open={open} onOpenChange={(o) => (o ? begin() : finish())}>
      <Popover.Trigger asChild>
        <button type="button" aria-label={`Edit ${label}`} aria-busy={saving || undefined}
          className={cn("-mx-1 block min-h-6 w-[calc(100%+0.5rem)] min-w-8 cursor-pointer rounded-sm px-1 text-left text-inherit hover:bg-accent hover:ring-1 hover:ring-input focus-visible:ring-2 focus-visible:ring-ring",
            saving && "opacity-50", className)}>
          {empty ? <span className="whitespace-nowrap text-muted-foreground opacity-0 group-hover/row:opacity-60 [button:focus-visible>&]:opacity-60">{placeholder}</span> : children}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={4} collisionPadding={8} aria-label={label} onEscapeKeyDown={() => { cancelled.current = true; }}
          className="z-50 w-72 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0">
          <div className="max-h-72 overflow-y-auto">
            {groups.map((g) => (
              <div key={g || "_"}>
                {g && <div className="px-2 pt-2 pb-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{g}</div>}
                {options.filter((o) => (o.group ?? "") === g).map((o) => (
                  <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 hover:bg-accent">
                    <Checkbox checked={picked.includes(o.value)} onCheckedChange={toggle(o.value)} aria-label={o.label} />
                    <span className="min-w-0 truncate">{o.label}</span>
                  </label>
                ))}
              </div>
            ))}
            {picked.filter((v) => !options.some((o) => o.value === v)).map((v) => (
              <label key={v} className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 hover:bg-accent">
                <Checkbox checked onCheckedChange={toggle(v)} aria-label={v} /><span className="min-w-0 truncate">{v}</span>
              </label>
            ))}
          </div>
          {otherLabel && (
            <Input value={other} onChange={(e) => setOther(e.target.value)} placeholder={otherLabel} aria-label={otherLabel} maxLength={100} className="mt-1 h-7 text-sm"
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); finish(); } }} />
          )}
          <div className="mt-1 flex items-center justify-between gap-1 border-t pt-1">
            <Button type="button" variant="ghost" size="xs" onClick={() => setPicked([])}>Clear</Button>
            <Button type="button" size="xs" onClick={finish}>Done</Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
