import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

/** Shown instead of the page's data when it can't be read and there is no trustworthy copy to show. */
export default function LoadError({ message, onRetry }) {
  return (
    <Card role="alert" className="mt-5 items-start gap-2 px-5 py-6 shadow-none">
      <b className="text-base">{message || "Can't read this page's data right now."}</b>
      <p className="text-muted-foreground">Nothing is shown rather than out-of-date or made-up numbers. Try again in a moment; if it keeps failing, the database or sheet connection needs attention.</p>
      <Button variant="outline" onClick={onRetry}>Try again</Button>
    </Card>
  );
}
