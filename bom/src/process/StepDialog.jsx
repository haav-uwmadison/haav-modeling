import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import MultiPick from "@/components/MultiPick";
import PartPicker from "./PartPicker";
import { Checkbox } from "@/components/ui/checkbox";
import { lineage, people, send, subtree } from "@/lib/bom";

const FIELDS = ["name", "owner", "start", "end", "dependsOn", "status", "notes", "kind", "locked"];
const BLANK = "__blank";

function Field({ label, id, wide, children }) {
  return <div className={wide ? "col-span-2 grid gap-1.5" : "grid min-w-0 gap-1.5"}><Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>{children}</div>;
}

/** The add and edit form for a phase or step. Mount it with a new key for each item opened. */
export default function StepDialog({ mode, node, roots, byId, options, bom, onClose, onSaved, onDelete }) {
  const creating = mode === "create";
  const [parentId, setParentId] = useState(creating && node ? node.id : "");
  const [values, setValues] = useState(() => {
    const start = creating ? { status: "Not started", kind: "step", locked: false } : node;
    return Object.fromEntries(FIELDS.map((f) => [f, f === "dependsOn" ? (start[f] ?? []).join(", ") : String(start[f] ?? "")]));
  });
  const [parts, setParts] = useState(() => (creating ? [] : node.parts ?? []));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (field) => (value) => setValues((v) => ({ ...v, [field]: value }));
  const typed = (f) => values[f].trim();
  const before = (f) => (f === "dependsOn" ? node.dependsOn.join(", ") : String(node[f] ?? ""));

  async function submit(event) {
    event.preventDefault();
    if (creating && !parentId) return setError("Choose where it goes");
    setSaving(true);
    setError("");
    try {
      if (creating) {
        const given = Object.fromEntries(FIELDS.map((f) => [f, typed(f)]));
        if (parts.length && values.kind !== "milestone") given.parts = parts;
        const { id } = await send({ action: "create", parentId, values: given }, "/api/plan");
        await onSaved({ createdId: id, parentId });
      } else {
        const changed = FIELDS.filter((f) => typed(f) !== before(f));
        const partsChanged = JSON.stringify(parts) !== JSON.stringify(node.parts ?? []);
        if (changed.length || partsChanged) {
          await send({ action: "update", id: node.id, expectName: node.name,
            changes: { ...Object.fromEntries(changed.map((f) => [f, typed(f)])), ...(partsChanged ? { parts } : {}) },
            expect: { ...Object.fromEntries(changed.map((f) => [f, before(f)])), ...(partsChanged ? { parts: node.parts ?? [] } : {}) } }, "/api/plan");
          await onSaved({});
        }
      }
      onClose();
    } catch (e) {
      setError(e.message);
      setSaving(false);
    }
  }

  const text = (field, label, props = {}, wide = false) => (
    <Field label={label} id={field} wide={wide}>
      <Input id={field} value={values[field]} onChange={(e) => set(field)(e.target.value)} {...props} />
    </Field>
  );
  const all = roots.flatMap(subtree);
  const leafy = creating || node.leaf;  // dates and status of a phase come from its steps
  const milestone = values.kind === "milestone";
  const peopleOptions = [...new Set([...(options?.people ?? []), ...all.flatMap((n) => people(n.owner))])].sort().map((p) => [p, p]);
  const stepOptions = all.filter((n) => n.leaf && n.id !== node?.id).map((n) => ({ value: n.id, label: `${n.id} ${n.name}`, group: `${lineage(n)[0].id} ${lineage(n)[0].name}` }));
  const pick = (field, label, list, otherLabel, shown) => (
    <Field label={label} id={field}>
      <MultiPick label={label} values={field === "owner" ? people(values.owner) : values.dependsOn.split(",").map((s) => s.trim()).filter(Boolean)} options={list} otherLabel={otherLabel}
        onDone={(next) => set(field)(next.join(", "))} className="flex h-9 w-full items-center rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs hover:bg-transparent hover:ring-0 mx-0 min-h-9">
        {shown || <span className="text-muted-foreground">Choose…</span>}
      </MultiPick>
    </Field>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{creating ? "Add a step" : `Edit ${node.id} ${node.name}`}</DialogTitle>
          <DialogDescription>{creating ? "A new step under a phase, or a sub-step under a step." : node.leaf ? "A step of the build." : "A phase; its dates and status come from the steps under it."}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            {creating && (
              <Field label="Add under" id="parent" wide>
                <Select value={parentId} onValueChange={setParentId}>
                  <SelectTrigger id="parent" className="w-full"><SelectValue placeholder="Choose where it goes" /></SelectTrigger>
                  <SelectContent position="popper" className="max-h-80">
                    {all.map((n) => <SelectItem key={n.id} value={n.id}><span style={{ paddingLeft: (lineage(n).length - 1) * 14 }}>{n.id} {n.name}</span></SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            )}
            {text("name", "Description", { required: true, maxLength: 500, autoFocus: true }, true)}
            {leafy && (
              <Field label="Kind" id="kind">
                <Select value={values.kind || "step"} onValueChange={set("kind")}>
                  <SelectTrigger id="kind" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent position="popper"><SelectItem value="step">Step (start and end)</SelectItem><SelectItem value="milestone">Milestone (one date)</SelectItem></SelectContent>
                </Select>
              </Field>
            )}
            {pick("owner", "Owner", peopleOptions.map(([v, l]) => ({ value: v, label: l })), "Someone else", values.owner)}
            {leafy && text("start", milestone ? "Date" : "Start", { type: "date" })}
            {leafy && !milestone && text("end", "End", { type: "date" })}
            {leafy && (
              <Field label="Status" id="status">
                <Select value={values.status || BLANK} onValueChange={(v) => set("status")(v === BLANK ? "" : v)}>
                  <SelectTrigger id="status" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent position="popper">
                    {[...new Set(["", ...(options?.status ?? []), values.status])].map((v) => <SelectItem key={v || BLANK} value={v || BLANK}>{v || "(blank)"}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
            )}
            {leafy && pick("dependsOn", "Depends on", stepOptions, "", values.dependsOn)}
            {leafy && !milestone && options?.partLinks !== false && (
              <Field label="BOM parts this step needs" id="parts-search" wide><PartPicker value={parts} onChange={setParts} bom={bom} /></Field>
            )}
            {text("notes", "Notes", { maxLength: 2000 }, true)}
            {leafy && (
              <label className="col-span-2 flex items-center gap-2 text-sm">
                <Checkbox id="locked" checked={values.locked === "true"} onCheckedChange={(c) => set("locked")(c ? "true" : "false")} />
                Lock the dates (dragging on the chart won't move them)
              </label>
            )}
          </div>
          <p role="alert" className="min-h-5 text-amber-700 dark:text-amber-300">{error}</p>
          <DialogFooter>
            {!creating && <Button type="button" variant="outline" className="text-destructive sm:mr-auto" onClick={() => onDelete(node)}>Delete</Button>}
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : creating ? "Add step" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
