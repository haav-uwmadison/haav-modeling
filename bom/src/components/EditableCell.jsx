import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const BLANK = "__blank";  // a select item can't have an empty value

/**
 * A value that turns into its editor when clicked. Enter or clicking away saves, Escape cancels.
 * `value` is the stored field; `children` is how the table shows it, which may be a computed figure.
 */
export default function EditableCell({ label, value, kind = "text", options, hint, placeholder = "—", required, saving, disabled, onSave, className, children }) {
  const [start, setStart] = useState(null);  // the value when editing began, to catch someone else's change
  const button = useRef(null);
  const finished = useRef(true);
  const refocus = useRef(false);
  const editing = start !== null;

  useEffect(() => {
    if (!editing && refocus.current) { refocus.current = false; button.current?.focus(); }
  }, [editing]);

  if (disabled) return children;

  function begin() {
    finished.current = false;
    setStart({ value });
  }

  function end(next, keepFocus) {
    if (finished.current) return;
    finished.current = true;
    refocus.current = keepFocus;
    const before = start.value;
    setStart(null);
    if (next !== undefined && next !== (before ?? (kind === "number" ? null : ""))) onSave(next, before ?? (kind === "number" ? null : ""));
  }

  /** What the input holds, or undefined if it isn't something that can be saved. */
  function read(input) {
    if (!input.checkValidity()) return undefined;
    if (kind === "number") return input.value === "" ? null : Number(input.value);
    return input.value.trim();
  }

  // The editor floats over the value instead of replacing it, so the table doesn't move:
  // the value stays in place, hidden, and holds the cell's size while it's being edited.
  const box = "absolute -top-0.5 z-[15]";
  const wide = kind === "number" ? "-right-1 w-24 min-w-[calc(100%+0.5rem)]" : "-left-1 w-[calc(100%+0.5rem)] min-w-56";
  let editor = null;
  if (editing && kind === "select") {
    editor = (
      <Select defaultOpen value={value || BLANK} onValueChange={(v) => end(v === BLANK ? "" : v, true)} onOpenChange={(open) => !open && setTimeout(() => end(undefined, true))}>
        <SelectTrigger size="sm" aria-label={label} className={cn(box, "-left-1 h-7 w-36 bg-background font-normal data-[size=sm]:h-7 dark:bg-background")}><SelectValue /></SelectTrigger>
        <SelectContent position="popper">
          {[...new Set(["", ...(options ?? []), value ?? ""])].map((v) => <SelectItem key={v || BLANK} value={v || BLANK}>{v || "(blank)"}</SelectItem>)}
        </SelectContent>
      </Select>
    );
  } else if (editing) {
    const note = [hint, kind === "date" && "Enter saves, Escape cancels"].filter(Boolean).join(" · ");
    editor = (
      <span className={cn(box, wide)}>
        <Input autoFocus aria-label={label} defaultValue={start.value ?? ""} className={cn("h-7 bg-background px-2 text-sm font-normal dark:bg-background", kind === "number" && "text-right", className)}
          type={kind} {...(kind === "number" ? { min: 0, step: "any" } : { maxLength: kind === "url" ? 2000 : 500, required: required || label.startsWith("Description") })}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === "Escape") end(undefined, true);
            if (e.key === "Enter") {
              e.preventDefault();
              if (read(e.target) === undefined) e.target.reportValidity();
              else end(read(e.target), true);
            }
          }}
          onBlur={(e) => end(read(e.target), false)} />
        {note && <span className={cn("absolute top-full mt-0.5 rounded-sm bg-popover px-1 text-[11px] font-normal whitespace-nowrap text-muted-foreground shadow-sm", kind === "number" ? "right-0" : "left-0")}>{note}</span>}
      </span>
    );
  }

  const empty = !saving && (children === null || children === undefined || children === false || children === "");
  return (
    <span className="relative block">
      <button ref={button} type="button" aria-label={`Edit ${label}`} aria-busy={saving || undefined} onClick={begin} tabIndex={editing ? -1 : undefined}
        className={cn("-mx-1 block min-h-6 min-w-8 cursor-text rounded-sm px-1 text-inherit hover:bg-accent hover:ring-1 hover:ring-input focus-visible:ring-2 focus-visible:ring-ring",
          "w-[calc(100%+0.5rem)] [text-align:inherit]", saving && "opacity-50", editing && "invisible", className)}>
        {saving ? (kind === "url" ? "saving…" : String(value ?? "") || "(blank)")
          : empty ? <span className="whitespace-nowrap text-muted-foreground opacity-0 group-hover/row:opacity-60 [button:focus-visible>&]:opacity-60 [@media(hover:none)]:opacity-40">{placeholder}</span>
          : children}
      </button>
      {editor}
    </span>
  );
}
