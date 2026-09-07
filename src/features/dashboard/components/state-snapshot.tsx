import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "../utils/format";
import type { DashboardViewModel } from "../types";

export function StateSnapshot({ data }: { data: DashboardViewModel }) {
  return (
    <Card className="rounded-lg">
      <CardHeader>
        <CardTitle>Which state saves more?</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Current state</p>
            <p className="text-2xl font-semibold">{data.stateSnapshot.state}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Lowest modeled state</p>
            <p className="text-2xl font-semibold">{data.stateSnapshot.lowestTaxState ?? "Not determined"}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Potential delta</p>
            <p className="text-2xl font-semibold">
              {data.stateSnapshot.potentialStateSavings === null
                ? "Not determined"
                : formatCurrency(data.stateSnapshot.potentialStateSavings)}
            </p>
          </div>
        </div>
        <Button asChild variant="outline">
          <Link href="/state-compare">Open state comparison</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
