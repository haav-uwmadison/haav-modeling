import { useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { send, subtree } from "@/lib/bom";

export default function DeleteDialog({ node, onClose, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const count = subtree(node).length;

  async function remove(event) {
    event.preventDefault();  // stay open until the sheet answers
    setBusy(true);
    setError("");
    try {
      await send({ action: "delete", id: node.id, expectName: node.name, count });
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
            This removes it{count > 1 && ` and the ${count - 1} item${count > 2 ? "s" : ""} under it`} from the spreadsheet.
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
