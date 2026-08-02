import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";

export function StateCompareView({
  primaryState,
  currentStateLiability,
  message,
}: {
  primaryState: string | null;
  currentStateLiability: number | null;
  message: string;
}) {

  return (
    <div className="space-y-5">
      <Card className="rounded-lg">
        <CardHeader><CardTitle>State comparison needs scenario facts</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>{message}</p>
          <p>Taxlyo no longer compares a taxpayer to an invented agency-owner profile or guesses relocation savings from a state name. A valid relocation model needs target residency dates, source-income allocation, property/business location, reciprocity, credits for tax paid, and local-tax facts.</p>
          <Button asChild type="button" variant="outline"><Link href="/onboarding">Review residency facts</Link></Button>
        </CardContent>
      </Card>

      <div className="grid gap-3 md:grid-cols-3">
        <StateMetric label="Current resident state" value={primaryState ?? "Not set"} />
        <StateMetric label="Current state liability" value={currentStateLiability === null ? "Pending facts" : `$${Math.round(currentStateLiability).toLocaleString()}`} />
        <StateMetric label="Relocation result" value="Needs scenario" />
      </div>
    </div>
  );
}

function StateMetric({ label, value }: { label: string; value: string }) {
  return (
    <Card className="rounded-lg">
      <CardContent className="pt-2">
        <p className="text-xs uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className="mt-2 text-2xl font-semibold">{value}</p>
      </CardContent>
    </Card>
  );
}
