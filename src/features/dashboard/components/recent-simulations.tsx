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
        <p className="rounded-md border bg-background px-3 py-3 text-sm text-muted-foreground">
          No saved simulations are attached to this profile yet. Sample taxpayer scenarios are not shown as your tax
          history.
        </p>
        <Button asChild size="sm" variant="outline">
          <Link href="/simulations">Create a planning scenario</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
