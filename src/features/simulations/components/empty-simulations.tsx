import Link from "next/link";
import { Button } from "@/components/ui/button";

export function EmptySimulations() {
  return (
    <div className="rounded-lg border bg-card p-6 text-center">
      <h2 className="text-lg font-semibold">No simulations yet</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Run your first scenario to compare entity choices, state impact, deductions, and quarterly estimates.
      </p>
      <Button asChild className="mt-4">
        <Link href="/simulations">Start simulation</Link>
      </Button>
    </div>
  );
}
