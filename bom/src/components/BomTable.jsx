import { cn } from "cn";
import { ChevronDownIcon, ChevronRightIcon, ExternalLinkIcon, PencilIcon, PlusIcon } from "lucide-react";
import EditableCell from "@/components/EditableCell";
import { StatusBadge, StatusSelect } from "@/components/StatusSelect";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { money, pounds, statusesFor, subtree, sum } from "@/lib/bom";

const NUM = "text-right tabular-nums align-top";
const host = (link) => { try { return new URL(link).hostname.replace(/^www\./, ""); } catch { return "the link"; } };

function Note({ children, warn }) {
  return <span className={cn("block text-xs font-normal", warn ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>{children}</span>;
}

/** "Needed by 1.3, 2.4": the process steps (not yet done) that link to this item. Nothing at all when there are none. */
function NeededBy({ steps }) {
  if (!steps?.length) return null;
  const shown = steps.slice(0, 3);
  return (
    <span className="block text-xs font-normal text-muted-foreground" data-testid="needed-by">
      Needed by{" "}
      {shown.map((s, i) => (
        <span key={s.id}>{i > 0 && ", "}<a className="text-link underline" href={`/process?step=${encodeURIComponent(s.id)}`} title={`${s.id} ${s.name}`}>{s.id}</a></span>
      ))}
      {steps.length > shown.length && <span title={steps.slice(3).map((s) => `${s.id} ${s.name}`).join("\n")}> and {steps.length - shown.length} more</span>}
    </span>
  );
}

/** Returns null when there is nothing to show, so an editable cell can offer a placeholder. */
function weight(n, parts, counted) {
  if (parts) {
    const missing = parts.filter((x) => x.missingWt).length;
    if (!n.onBoat && !missing) return null;
    return <>{n.onBoat && pounds(sum(counted, "ownWt"))}{missing > 0 && <Note warn>{missing} missing</Note>}</>;
  }
  if (n.missingWt) return <Note warn>no weight</Note>;
  if (!n.onBoat || (n.unitWt == null && !n.wtBasis)) return null;
  return <>{n.unitWt != null && pounds(n.ownWt || 0)}{n.wtBasis && <Note>{n.wtBasis.toLowerCase()}</Note>}</>;
}

function Cost({ n, parts, counted }) {
  if (!parts) return n.unpriced ? null : money(n.ownCost);
  const unpriced = parts.filter((x) => x.unpriced).length;
  return <>{money(sum(counted, "ownCost"))}{unpriced > 0 && <Note>{unpriced} unpriced</Note>}</>;
}

export default function BomTable({ roots, needs, filtered, closed, onToggle, canEdit, added, options, pending, onSave, onOpen }) {
  const { matched, visible, forcedOpen } = filtered;

  const rows = (n, depth) => {
    if (!visible.has(n)) return [];
    const branch = n.children.length > 0;
    const open = forcedOpen || !closed.has(n.id);
    const counted = branch ? subtree(n).filter((x) => matched.has(x)) : null;
    const parts = counted?.filter((x) => x.leaf);
    const Chevron = open ? ChevronDownIcon : ChevronRightIcon;
    const waiting = pending[n.id] ?? {};
    const shown = { ...n, ...Object.fromEntries(Object.entries(waiting).map(([field, w]) => [field, w.value])) };

    // Props that make one field of this row editable in place.
    const field = (name, label, allowed = true) => ({
      label: `${label} of ${n.id} ${shown.name}`, value: shown[name], saving: name in waiting, disabled: !canEdit || !allowed,
      onSave: (value, before) => onSave(shown, name, value, before),
    });
    // An assembly's own weight and cost add to its parts', so offer them in place only where one is already set.
    const ownWeight = n.onBoat && (!branch || n.unitWt != null);
    const ownCost = !branch || n.unitCost != null;

    const row = (
      <TableRow key={n.id} data-id={n.id}
        className={cn("group/row", branch && "font-semibold", depth === 0 && "border-t-2 bg-muted font-bold", n.id === added && "bg-emerald-100 hover:bg-emerald-100 dark:bg-emerald-950 dark:hover:bg-emerald-950")}>
        <TableCell className={cn("min-w-72 align-top whitespace-normal sm:sticky sm:left-0 sm:z-[1] sm:shadow-[1px_0_0_var(--color-border)] xl:shadow-none",
          // The pinned cell needs a solid background of its own that matches the row's: assemblies are tinted (has-aria-expanded), the rest show only on hover.
          n.id === added ? "bg-emerald-100 dark:bg-emerald-950" : branch ? "bg-[color-mix(in_srgb,var(--muted)_50%,var(--background))]" : "bg-background group-hover/row:bg-[color-mix(in_srgb,var(--muted)_50%,var(--background))]")} style={{ paddingLeft: 8 + depth * 22 }}>
          <div className="flex items-start gap-1.5">
            {branch ? (
              <Button variant="ghost" size="icon-xs" disabled={forcedOpen} aria-expanded={open} aria-label={`${open ? "Close" : "Open"} ${n.name}`} onClick={() => onToggle(n.id)}>
                <Chevron />
              </Button>
            ) : <span className="w-6 shrink-0" />}
            <span className="mt-1 text-xs font-normal text-muted-foreground tabular-nums">{n.id}</span>
            <span className="min-w-0">
              <EditableCell {...field("name", "Description")}>{shown.name}</EditableCell>
              <NeededBy steps={needs.get(n.id)} />
            </span>
            {branch && canEdit && (
              <Button variant="outline" size="icon-xs" className="shrink-0 text-muted-foreground" title={`Add an item under ${n.id} ${n.name}`} aria-label={`New item under ${n.id} ${n.name}`} onClick={() => onOpen("create", n)}>
                <PlusIcon />
              </Button>
            )}
          </div>
        </TableCell>
        <TableCell className="align-top">
          {!branch && <EditableCell {...field("type", "Type")} kind="select" options={options.type}>{shown.type}</EditableCell>}
        </TableCell>
        <TableCell className={NUM}>
          <EditableCell {...field("qtyPer", "Quantity")} kind="number" hint="per parent">{n.qty != null ? `${n.qty} ${n.uom}` : null}</EditableCell>
        </TableCell>
        <TableCell className={NUM}>
          <EditableCell {...field("unitWt", "Weight", ownWeight)} kind="number" hint="lb each">{weight(n, parts, counted)}</EditableCell>
        </TableCell>
        <TableCell className={NUM}>
          <EditableCell {...field("unitCost", "Unit cost", ownCost)} kind="number" hint="$ each">{n.unitCost != null ? money(n.unitCost) : null}</EditableCell>
        </TableCell>
        <TableCell className={cn(NUM, "pt-2.5")}><Cost n={n} parts={parts} counted={counted} /></TableCell>
        <TableCell className="min-w-40 align-top whitespace-normal">
          {/* An empty part number sits beside the supplier, so rows without one stay a single line. */}
          <div className={cn("flex gap-2", shown.partNumber ? "flex-col gap-0" : "items-start")}>
            <span className="min-w-0 flex-1"><EditableCell {...field("supplier", "Supplier")}>{shown.supplier}</EditableCell></span>
            <span className={cn(!shown.partNumber && "shrink-0")}>
              <EditableCell {...field("partNumber", "Part number")} placeholder="part no." className={cn("text-xs font-normal text-muted-foreground", shown.partNumber && "min-h-4")}>{shown.partNumber}</EditableCell>
            </span>
          </div>
        </TableCell>
        <TableCell className="min-w-20 align-top">
          <div className="flex items-start gap-2">
            {n.link && !("link" in waiting) && (
              <a className="inline-flex items-center gap-1 text-link underline" href={n.link} target="_blank" rel="noopener noreferrer" title={`Opens ${host(n.link)} in a new tab`}>open<ExternalLinkIcon className="size-3" aria-hidden="true" /></a>
            )}
            <EditableCell {...field("link", "Link")} kind="url" className={cn(n.link && "text-xs text-muted-foreground")}>
              {n.link ? <span className="opacity-0 group-hover/row:opacity-100 [button:focus-visible>&]:opacity-100 [@media(hover:none)]:opacity-100">change</span> : null}
            </EditableCell>
          </div>
        </TableCell>
        <TableCell className="align-top">
          {canEdit && (!branch || n.status)
            ? <StatusSelect item={shown} value={shown.status} options={statusesFor(shown.type)} saving={"status" in waiting} onChange={(status) => onSave(shown, "status", status, shown.status)} />
            : <StatusBadge status={n.status} />}
        </TableCell>
        {canEdit && (
          <TableCell className="sticky right-0 z-10 w-10 bg-background px-1 align-top">
            <Button variant="ghost" size="icon-xs" className="text-muted-foreground" disabled={Object.keys(waiting).length > 0}
              title="All fields" aria-label={`All fields of ${n.id} ${n.name}`} onClick={() => onOpen("update", n)}>
              <PencilIcon />
            </Button>
          </TableCell>
        )}
      </TableRow>
    );
    return [row, ...(open ? n.children.flatMap((c) => rows(c, depth + 1)) : [])];
  };

  const body = roots.flatMap((n) => rows(n, 0));
  return (
    <Table containerClassName="overflow-x-visible">
      {/* Pinned to the top of the window while the page scrolls. The border is a shadow because a
          collapsed table border does not travel with a sticky header in every browser. */}
      <TableHeader className="sticky top-0 z-20 bg-background [&_th]:shadow-[inset_0_-1px_0_0_var(--color-border)] [&_tr]:border-0">
        <TableRow className="hover:bg-background">
          <TableHead className="bg-background sm:sticky sm:left-0 sm:z-[1]">Item</TableHead><TableHead>Type</TableHead><TableHead className="text-right">Qty per boat</TableHead>
          <TableHead className="text-right">Weight (lb)</TableHead><TableHead className="text-right">Unit cost</TableHead><TableHead className="text-right">Cost</TableHead>
          <TableHead>Supplier / part no.</TableHead><TableHead>Link</TableHead><TableHead>Status</TableHead>
          {canEdit && <TableHead className="sticky right-0 w-10 bg-background px-1"><span className="sr-only">All fields</span></TableHead>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {body.length ? body : <TableRow><TableCell colSpan={10}>No parts match.</TableCell></TableRow>}
      </TableBody>
    </Table>
  );
}
