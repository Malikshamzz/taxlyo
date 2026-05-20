import Link from "next/link";
import { Button } from "@/components/ui/button";

export function EmptyReports() {
  return (
    <div className="rounded-lg border bg-card p-6 text-center">
      <h2 className="text-lg font-semibold">No reports generated yet</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Generate a structured report after your first simulation to capture savings, risk, and state comparison.
      </p>
      <Button asChild className="mt-4">
        <Link href="/simulations">Run simulation</Link>
      </Button>
    </div>
  );
}
