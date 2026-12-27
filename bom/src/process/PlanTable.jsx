import { useCallback, useEffect, useState } from "react";
import { cn } from "cn";
import { ChevronDownIcon, ChevronRightIcon, ChevronsRightIcon, DiamondIcon, LockIcon, LockOpenIcon, PencilIcon, PlusIcon, TriangleAlertIcon } from "lucide-react";
import EditableCell from "@/components/EditableCell";
import MultiPick from "@/components/MultiPick";
import { StatusBadge, StatusSelect } from "@/components/StatusSelect";
import { Button } from "@/components/ui/button";
import PartsChip from "./PartsChip";
import { daysBetween, dependencyIssues, isActive, isLate, ROW_HEIGHT } from "@/lib/plan";
import { people } from "@/lib/bom";

export const HEADER_HEIGHT = 48;
const day = (iso) => (iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
const dayLong = (iso) => (iso ? new Date(iso + "T00:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "");
const cell = "h-[34px] overflow-visible whitespace-nowrap px-2 py-0 align-middle";  // one line only: a wrapped row would push the chart out of line
const reveal = "reveal";

/**
 * The left pane: the plan as a spreadsheet, one fixed-height row per entry of `rows` (so each lines up with its bar in the
 * chart beside it). It owns the vertical scroll; the parent keeps the chart's scroll in step through `scrollRef`/`onScroll`.
 * Nothing about hover lives here: the parent marks the hovered row on the DOM directly, so moving the mouse never re-renders.
 */
export default function PlanTable({ rows, byId, nodes, now, readiness, onEditParts, compact, canEdit, pending, field, selectedId, rel, added, options, scrollRef, onScroll, onHover, onSelect, onKeyNav, onToggle, onSave, onOpen, onAddUnder }) {
  const owners = options.people, steps = options.steps;
  const columns = canEdit ? 8 : 7;
  const [paneW, setPaneW] = useState(0);
  const name = paneW && paneW < 520 ? 170 : compact ? 300 : 320;  // on a phone the pinned name column must leave room for the dates
  const tableWidth = name + (compact ? 96 : 120) + 72 + 72 + (compact ? 140 : 148) + 120 + 200 + (canEdit ? 36 : 0);
  // Depends on and Notes sit to the right: the pane scrolls sideways (the name column stays put), and a fade plus a button say so.
  const [more, setMore] = useState(false);
  const measure = useCallback(() => {
    const el = scrollRef.current;
    if (el) { setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 4); setPaneW(el.clientWidth); }
  }, [scrollRef]);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [measure, scrollRef, rows.length, compact]);

  const body = rows.map((row, index) => {
    const n = row.node;
    const group = row.kind === "group";
    const branch = row.branch;
    const milestone = row.kind === "milestone";
    const waiting = (n && pending[n.id]) || {};
    const late = Boolean(n && isLate(n, now)), active = Boolean(n && isActive(n, now));
    const issues = n && n.leaf ? dependencyIssues(n, byId) : [];
    const Chevron = row.open ? ChevronDownIcon : ChevronRightIcon;
    const selected = row.id === selectedId;
    const relation = rel.needs.has(row.id) ? "needs" : rel.blocks.has(row.id) ? "blocks" : "";
    const lateDays = late ? daysBetween(milestone ? n.start : n.end, now) : 0;
    const solid = row.id === added ? "bg-emerald-100" : row.depth === 0 ? "bg-muted" : "bg-background";  // the pinned cells must not show what scrolls under them
    const roving = selected || (!selectedId && index === 0);
    return (
      <tr key={row.key} data-id={row.id} data-key={row.key} data-selected={selected ? "1" : undefined} data-rel={relation || undefined} data-now={active ? "1" : undefined} data-late={late ? "1" : undefined}
        aria-selected={selected} tabIndex={roving ? 0 : -1} onClick={() => onSelect(row.id)}
        className={cn("plan-row group/row border-b outline-none", (branch || group) && "font-semibold", row.depth === 0 && "bg-muted font-bold", row.id === added && "bg-emerald-100")}
        style={{ height: ROW_HEIGHT }}>
        <td className={cn(cell, solid, "plan-name relative sticky left-0 z-[6]")} style={{ paddingLeft: 6 + row.depth * 18 }}>
          <div className="flex items-center gap-1.5">
            {branch
              ? <Button variant="ghost" size="icon-xs" aria-expanded={row.open} aria-label={`${row.open ? "Close" : "Open"} ${row.name}`} onClick={(e) => { e.stopPropagation(); onToggle(row); }}><Chevron /></Button>
              : <span className="w-6 shrink-0" />}
            {/* Before the number, not after the name: on a phone the row's lock and + buttons cover the end of the name cell. */}
            {n && readiness.get(n.id) && <PartsChip step={n} r={readiness.get(n.id)} now={now} canEdit={canEdit} onEdit={() => onEditParts(n)} />}
            {!group && <span className="shrink-0 text-[11px] font-normal text-muted-foreground tabular-nums">{row.id}</span>}
            {milestone && <DiamondIcon className="size-3 shrink-0 fill-amber-500 text-amber-600" aria-label="Milestone" />}
            {group
              ? <span className="min-w-0 flex-1 truncate" title={row.name}>{row.name}<span className="ml-2 text-xs font-normal text-muted-foreground">{row.count} step{row.count === 1 ? "" : "s"}, {row.done} done</span></span>
              : <span className="min-w-0 flex-1" title={row.name}><EditableCell {...field(n, "name", "Description")} required className="truncate">{n.name}</EditableCell></span>}
            {canEdit && n?.leaf && n.locked && (
              <Button variant="ghost" size="icon-xs" className="shrink-0 text-muted-foreground" aria-pressed title="Dates are locked; click to unlock"
                aria-label={`Unlock dates of ${n.id} ${n.name}`} onClick={(e) => { e.stopPropagation(); onSave(n, { locked: false }, { locked: true }); }}><LockIcon /></Button>
            )}
          </div>
          {canEdit && n && (
            <div className="plan-name-actions reveal absolute top-1/2 right-1 z-[1] flex -translate-y-1/2 items-center gap-0.5 rounded-md bg-[inherit] pl-1">
              {n.leaf && !n.locked && (
                <Button variant="ghost" size="icon-xs" className="shrink-0 text-muted-foreground" aria-pressed={false} title="Lock the dates so dragging can't move them"
                  aria-label={`Lock dates of ${n.id} ${n.name}`} onClick={(e) => { e.stopPropagation(); onSave(n, { locked: true }, { locked: false }); }}><LockOpenIcon /></Button>
              )}
              <Button variant="outline" size="icon-xs" className="shrink-0 text-muted-foreground" title={`Add a step under ${n.id} ${n.name}`} aria-label={`New step under ${n.id} ${n.name}`} onClick={(e) => { e.stopPropagation(); onAddUnder(n); }}><PlusIcon /></Button>
            </div>
          )}
        </td>
        <td className={cell}>
          {group || branch ? "" : (
            <MultiPick label={`Owner of ${n.id} ${n.name}`} values={people(n.owner)} options={owners} otherLabel="Someone else" disabled={!canEdit} saving={"owner" in waiting}
              onDone={(next) => onSave(n, { owner: next.join(", ") }, { owner: n.owner })} className="truncate">{"owner" in waiting ? waiting.owner.value : n.owner}</MultiPick>
          )}
        </td>
        <td className={cn(cell, "tabular-nums")} title={issues.length ? `Starts before ${issues.map((i) => `${i.id} ${byId.get(i.id)?.name ?? ""} finishes (${day(i.end)})`).join(", ")}` : dayLong(row.start)}>
          <span className="flex items-center gap-1">
            {issues.length > 0 && <TriangleAlertIcon className="size-3.5 shrink-0 text-amber-600" aria-label="Starts before a step it waits on has finished" />}
            {branch || group ? day(row.start) : <EditableCell {...field(n, "start", milestone ? "Date" : "Start", "date")} className={issues.length ? "text-amber-800" : ""}>{day(n.start)}</EditableCell>}
          </span>
        </td>
        <td className={cn(cell, "tabular-nums")} title={late ? `${lateDays} day${lateDays === 1 ? "" : "s"} late` : dayLong(row.end)}>
          {branch || group ? day(row.end) : milestone ? <span className="text-muted-foreground">—</span>
            : <EditableCell {...field(n, "end", "End", "date")} className={late ? "font-medium text-red-700" : ""}>{day(n.end)}</EditableCell>}
        </td>
        <td className={cell}>
          {group ? <span className="text-xs font-normal text-muted-foreground">{row.done} of {row.count} done</span>
            : branch ? <StatusBadge status={n.rolledStatus} />
            : canEdit
              ? <StatusSelect item={n} value={"status" in waiting ? waiting.status.value : n.status} options={options.status} saving={"status" in waiting} onChange={(status) => onSave(n, { status }, { status: n.status })} className="w-full" />
              : <StatusBadge status={n.status} />}
        </td>
        {(
          <td className={cell} title={n?.leaf ? n.dependsOn.map((d) => (byId.get(d) ? `${d} ${byId.get(d).name}` : d)).join("\n") : ""}>
            {n?.leaf && !milestone ? (
              <MultiPick label={`Depends on of ${n.id} ${n.name}`} values={n.dependsOn} options={steps.filter((o) => o.value !== n.id)} disabled={!canEdit} saving={"dependsOn" in waiting}
                onDone={(next) => onSave(n, { dependsOn: next }, { dependsOn: n.dependsOn })} className="truncate">{"dependsOn" in waiting ? String(waiting.dependsOn.value) : n.dependsOn.join(", ")}</MultiPick>
            ) : null}
          </td>
        )}
        {(
          <td className={cn(cell, "font-normal")} title={n?.notes}>
            {n && !branch ? <EditableCell {...field(n, "notes", "Notes")} className="truncate">{n.notes}</EditableCell> : null}
          </td>
        )}
        {canEdit && (
          <td className={cn(cell, solid, "sticky right-0 z-[5] w-9 px-1")}>
            {n && <Button variant="ghost" size="icon-xs" className={cn("text-muted-foreground", reveal)} disabled={Object.keys(waiting).length > 0} title="All fields" aria-label={`All fields of ${n.id} ${n.name}`} onClick={(e) => { e.stopPropagation(); onOpen(n); }}><PencilIcon /></Button>}
          </td>
        )}
      </tr>
    );
  });

  return (
    <>
    <div ref={scrollRef} onScroll={(e) => { onScroll(e); measure(); }} onKeyDown={onKeyNav} onPointerOver={(e) => onHover(e.target.closest?.("tbody tr[data-id]")?.dataset.id ?? "")} onPointerLeave={() => onHover("")} data-testid="plan-scroll" className="plan-scroll absolute inset-0 overflow-auto">
      <table className="w-full table-fixed border-separate border-spacing-0 text-sm" style={{ minWidth: tableWidth }}>
        <colgroup>
          <col style={{ width: name }} /><col style={{ width: compact ? 96 : 120 }} /><col style={{ width: 72 }} /><col style={{ width: 72 }} />
          <col style={{ width: compact ? 140 : 148 }} /><col style={{ width: 120 }} /><col />{canEdit && <col style={{ width: 36 }} />}
        </colgroup>
        <thead>
          <tr style={{ height: HEADER_HEIGHT }}>
            {["Phase / step", "Owner", "Start", "End", "Status", "Depends on", "Notes"].map((h, i) => (
              <th key={h} scope="col" className={cn("sticky top-0 border-b bg-background px-2 text-left align-middle text-xs font-semibold text-muted-foreground", i === 0 ? "plan-name left-0 z-30" : "z-20")}>{h}</th>
            ))}
            {canEdit && <th className="sticky top-0 right-0 z-30 border-b bg-background px-1"><span className="sr-only">All fields</span></th>}
          </tr>
        </thead>
        <tbody>
          {body.length ? body : <tr><td colSpan={columns} className="px-3 py-8 text-center text-muted-foreground">No steps match.</td></tr>}
          <tr aria-hidden="true"><td colSpan={columns} style={{ height: 18 }} /></tr>
        </tbody>
      </table>
    </div>
    {more && (
      <>
        <div aria-hidden="true" className="plan-more-fade pointer-events-none absolute top-12 right-0 bottom-0 z-40 w-10" />
        <button type="button" data-testid="plan-more" title="Scroll sideways for Depends on and Notes" aria-label="More columns to the right: Depends on and Notes. Scroll the table sideways."
          onClick={() => scrollRef.current?.scrollBy({ left: 260, behavior: "smooth" })}
          className="absolute right-5 bottom-3 z-40 flex h-8 items-center gap-1 rounded-full border bg-background px-2.5 text-xs font-medium text-muted-foreground shadow-sm hover:bg-accent hover:text-foreground">
          Depends on, Notes<ChevronsRightIcon className="size-3.5" />
        </button>
      </>
    )}
    </>
  );
}
