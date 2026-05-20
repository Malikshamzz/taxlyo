import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { demoTaxProfiles } from "@/services/tax-engine";

export function RecentSimulations() {
  return (
    <Card className="rounded-lg">
      <CardHeader>
        <CardTitle>Recent simulations</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {Object.values(demoTaxProfiles).slice(0, 3).map((profile) => (
          <div key={profile.id} className="flex items-center justify-between rounded-md border px-3 py-2">
            <div>
              <p className="text-sm font-medium">{profile.name}</p>
              <p className="text-xs text-muted-foreground">
                {profile.state} · {profile.entityType.replaceAll("_", " ")}
              </p>
            </div>
            <Button asChild size="sm" variant="ghost">
              <Link href="/simulations">Open</Link>
            </Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
