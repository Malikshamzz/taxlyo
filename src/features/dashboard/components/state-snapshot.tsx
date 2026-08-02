import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrency } from "../utils/format";
import type { DashboardViewModel } from "../types";

export function StateSnapshot({ data }: { data: DashboardViewModel }) {
  return (
    <Card className="rounded-lg">
      <CardHeader>
        <CardTitle>State tax status</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Current state</p>
            <p className="text-2xl font-semibold">{data.stateSnapshot.state ?? "Not set"}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider text-muted-foreground">Projected state liability</p>
            <p className="text-2xl font-semibold">
              {data.stateSnapshot.taxLiability === null ? "Pending" : formatCurrency(data.stateSnapshot.taxLiability)}
            </p>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">{data.stateSnapshot.reviewMessage}</p>
        <Button asChild variant="outline">
          <Link href="/state-compare">Open state comparison</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
