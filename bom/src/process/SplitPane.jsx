import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { clampLeft } from "@/lib/plan";

const DEFAULT_RATIO = 0.5;
const KEY = "haav-process-split";

/** The width of an element, kept current: `const [ref, width] = useWidth()`, then `ref={ref}` (the element may mount late). */
export function useWidth() {
  const [el, setEl] = useState(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const watch = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    watch.observe(el);
    return () => watch.disconnect();
  }, [el]);
  return [setEl, width];
}

/**
 * Two panes with a draggable divider. `layout` (from layoutFor) says whether both show, or just one; the divider's
 * position is remembered per browser as a share of the width, so it survives window resizes. The divider is a
 * keyboard-reachable separator: arrow keys nudge it, Home/End collapse a side, Enter or a double-click resets it.
 */
export default function SplitPane({ layout, left, right, onCollapse, className }) {
  const box = useRef(null);
  const [boxRef, total] = useWidth();
  const [ratio, setRatio] = useState(() => { const v = Number(localStorage.getItem(KEY)); return v > 0.1 && v < 0.9 ? v : DEFAULT_RATIO; });
  const [dragging, setDragging] = useState(false);
  const leftPx = Math.round(clampLeft(ratio * total, total, layout.minPane ?? 320));

  const setLeft = useCallback((px) => {
    if (!total) return;
    const next = clampLeft(px, total, layout.minPane ?? 320) / total;
    setRatio(next);
    localStorage.setItem(KEY, String(next));
  }, [total, layout.minPane]);

  function drag(e) {
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    setDragging(true);
    const x0 = box.current.getBoundingClientRect().left;
    const move = (ev) => setLeft(ev.clientX - x0);
    const up = () => { setDragging(false); el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  }
  function key(e) {
    const step = e.shiftKey ? 96 : 24;
    if (e.key === "ArrowLeft") setLeft(leftPx - step);
    else if (e.key === "ArrowRight") setLeft(leftPx + step);
    else if (e.key === "Home") onCollapse("chart");
    else if (e.key === "End") onCollapse("table");
    else if (e.key === "Enter") setLeft(DEFAULT_RATIO * total);
    else return;
    e.preventDefault();
  }

  return (
    <div ref={(el) => { box.current = el; boxRef(el); }} className={cn("relative flex min-h-0 flex-1", dragging && "select-none", className)}>
      {layout.show !== "chart" && <section aria-label="Steps table" className="relative min-w-0" style={{ width: layout.split ? leftPx : "100%" }}>{left}</section>}
      {layout.split && (
        <div role="separator" aria-orientation="vertical" aria-label="Resize the table and the chart" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((leftPx / (total || 1)) * 100)}
          tabIndex={0} onPointerDown={drag} onKeyDown={key} onDoubleClick={() => setLeft(DEFAULT_RATIO * total)}
          className={cn("group/divider relative z-30 w-2 shrink-0 cursor-col-resize touch-none border-x bg-muted outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring", dragging && "bg-accent")}>
          <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border group-hover/divider:bg-ring" />
          <span className="absolute top-1/2 left-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col gap-1">
            <button type="button" aria-label="Collapse the table (chart only)" title="Collapse the table" onPointerDown={(e) => e.stopPropagation()} onClick={() => onCollapse("chart")}
              className="grid size-5 place-items-center rounded border bg-background text-muted-foreground shadow-sm hover:text-foreground"><ChevronLeftIcon className="size-3.5" /></button>
            <button type="button" aria-label="Collapse the chart (table only)" title="Collapse the chart" onPointerDown={(e) => e.stopPropagation()} onClick={() => onCollapse("table")}
              className="grid size-5 place-items-center rounded border bg-background text-muted-foreground shadow-sm hover:text-foreground"><ChevronRightIcon className="size-3.5" /></button>
          </span>
        </div>
      )}
      {layout.show !== "table" && <section aria-label="Schedule chart" className="relative min-w-0 flex-1">{right}</section>}
    </div>
  );
}
