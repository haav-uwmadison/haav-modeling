import { useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { send, subtree } from "@/lib/bom";

export default function DeleteStepDialog({ node, nodes, onClose, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const gone = subtree(node);
  const goneIds = new Set(gone.map((n) => n.id));
  const dependents = nodes.filter((n) => !goneIds.has(n.id) && n.dependsOn.some((d) => goneIds.has(d)));

  async function remove(event) {
    event.preventDefault();  // stay open until the plan answers
    setBusy(true);
    setError("");
    try {
      await send({ action: "delete", id: node.id, expectName: node.name, count: gone.length }, "/api/plan");
      await onDeleted();
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
      await onDeleted();
    }
  }

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {node.id} {node.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This removes it{gone.length > 1 && ` and the ${gone.length - 1} step${gone.length > 2 ? "s" : ""} under it`} from the plan.
            {dependents.length > 0 && ` ${dependents.length} other step${dependents.length > 1 ? "s" : ""} depend on ${gone.length > 1 ? "them" : "it"}; that link is dropped.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <p role="alert" className="min-h-5 text-amber-700 dark:text-amber-300">{error}</p>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busy} onClick={remove}>{busy ? "Deleting…" : "Delete"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
