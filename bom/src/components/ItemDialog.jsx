import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { lineage, send, statusesFor, subtree } from "@/lib/bom";

const FIELDS = ["name", "type", "status", "qtyPer", "uom", "unitWt", "wtBasis", "unitCost", "supplier", "partNumber", "onBoat", "link"];
const NUMERIC = ["qtyPer", "unitWt", "unitCost"];
const BLANK = "__blank";  // a select item can't have an empty value

function Field({ label, id, wide, children }) {
  return <div className={wide ? "col-span-2 grid gap-1.5" : "grid min-w-0 gap-1.5"}><Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>{children}</div>;
}

/** The add and edit form. Mount it with a new key for each item opened. */
export default function ItemDialog({ mode, node, roots, byId, options, onClose, onSaved, onDelete }) {
  const creating = mode === "create";
  const [parentId, setParentId] = useState(creating && node ? node.id : "");
  const [values, setValues] = useState(() => {
    const start = creating ? { name: "", type: "Purchased", status: "Not ordered", qtyPer: 1, uom: "ea", onBoat: node?.onBoat ?? true } : node;
    return Object.fromEntries(FIELDS.map((f) => [f, f === "onBoat" ? Boolean(start[f]) : String(start[f] ?? "")]));
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const nameInput = useRef(null);
  const set = (field) => (value) => setValues((v) => ({ ...v, [field]: value }));

  const typed = (f) => (f === "onBoat" ? values[f] : NUMERIC.includes(f) ? (values[f] === "" ? null : Number(values[f])) : values[f].trim());
  const before = (f) => (f === "onBoat" ? Boolean(node[f]) : node[f] ?? (NUMERIC.includes(f) ? null : ""));

  async function submit(event) {
    event.preventDefault();
    if (creating && !parentId) return setError("Choose where it goes");
    setSaving(true);
    setError("");
    try {
      if (creating) {
        const { id } = await send({ action: "create", parentId, values: Object.fromEntries(FIELDS.map((f) => [f, typed(f)])) });
        await onSaved({ createdId: id, parentId });
      } else {
        // Only what was changed is sent, with the old values so a clash with someone else's edit is caught.
        const changed = FIELDS.filter((f) => typed(f) !== before(f));
        // A restored link is looked up by name, so write it into the sheet when renaming.
        if (changed.includes("name") && node.link && !changed.includes("link")) changed.push("link");
        if (changed.length) {
          await send({ action: "update", id: node.id, expectName: node.name,
            changes: Object.fromEntries(changed.map((f) => [f, typed(f)])),
            expect: Object.fromEntries(changed.map((f) => [f, before(f)])) });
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
  const number = (field, label) => text(field, label, { type: "number", min: 0, step: "any" });
  // Switching between bought and made moves a status that no longer fits to the new list's first step.
  const setType = (type) => setValues((v) => ({ ...v, type, status: !v.status || statusesFor(type).includes(v.status) ? v.status : statusesFor(type)[0] }));
  const choice = (field, label, list = options?.[field] ?? [], onChange = set(field)) => (
    <Field label={label} id={field}>
      <Select value={values[field] || BLANK} onValueChange={(v) => onChange(v === BLANK ? "" : v)}>
        <SelectTrigger id={field} className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent position="popper">
          {[...new Set(["", ...list, values[field]])].map((v) => <SelectItem key={v || BLANK} value={v || BLANK}>{v || "(blank)"}</SelectItem>)}
        </SelectContent>
      </Select>
    </Field>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl"
        onOpenAutoFocus={(e) => { if (creating && node) { e.preventDefault(); nameInput.current?.focus(); } }}>
        <DialogHeader>
          <DialogTitle>{creating ? "Add an item" : `Edit ${node.id} ${node.name}`}</DialogTitle>
          <DialogDescription>Saved to the team spreadsheet.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            {creating && (
              <Field label="Add under" id="parent" wide>
                <Select value={parentId} onValueChange={(id) => { setParentId(id); set("onBoat")(byId.get(id).onBoat); }}>
                  <SelectTrigger id="parent" className="w-full"><SelectValue placeholder="Choose where it goes" /></SelectTrigger>
                  <SelectContent position="popper" className="max-h-80">
                    {roots.flatMap(subtree).map((n) => (
                      <SelectItem key={n.id} value={n.id}><span style={{ paddingLeft: (lineage(n).length - 1) * 14 }}>{n.id} {n.name}</span></SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            {text("name", "Description", { ref: nameInput, required: true, maxLength: 500 }, true)}
            {choice("type", "Type", options?.type, setType)}
            {choice("status", "Status", statusesFor(values.type))}
            {number("qtyPer", "Qty per parent")}
            {text("uom", "Unit of measure", { maxLength: 20 })}
            {number("unitWt", "Unit weight (lb)")}
            {choice("wtBasis", "Weight basis")}
            {number("unitCost", "Unit cost ($)")}
            {text("supplier", "Supplier", { maxLength: 500 })}
            {text("partNumber", "Part no.", { maxLength: 500 })}
            <div className="flex items-end gap-2 pb-2.5">
              <Checkbox id="onBoat" checked={values.onBoat} onCheckedChange={(v) => set("onBoat")(v === true)} />
              <Label htmlFor="onBoat">On the boat</Label>
            </div>
            {text("link", "Link", { type: "url", maxLength: 2000, placeholder: "https://" }, true)}
          </div>
          <p role="alert" className="min-h-5 text-amber-700 dark:text-amber-300">{error}</p>
          <DialogFooter>
            {!creating && node.id.includes(".") && <Button type="button" variant="outline" className="text-destructive sm:mr-auto" onClick={() => onDelete(node)}>Delete</Button>}
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : creating ? "Add to spreadsheet" : "Save to spreadsheet"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
