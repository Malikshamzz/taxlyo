import Link from "next/link";
import { Button } from "@/components/ui/button";

export function EmptyDashboard() {
  return (
    <div className="rounded-lg border bg-card p-6 text-center">
      <h2 className="text-lg font-semibold">Start with your first simulation</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Add income, state, filing status, and deductions to get your first tax clarity report.
      </p>
      <Button asChild className="mt-4">
        <Link href="/simulations">Run simulation</Link>
      </Button>
    </div>
  );
}
