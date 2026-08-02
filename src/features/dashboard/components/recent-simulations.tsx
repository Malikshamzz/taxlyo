import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function RecentSimulations() {
  return (
    <Card className="rounded-lg">
      <CardHeader>
        <CardTitle>Recent simulations</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="rounded-md border bg-muted/20 px-3 py-3 text-sm text-muted-foreground">
          No verified taxpayer simulations are shown here yet. Planning scenarios stay separate from the canonical tax profile until their assumptions and source records are reviewed.
        </p>
        <Button asChild size="sm" variant="outline" className="w-full">
          <Link href="/simulations">Open planning scenarios</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
