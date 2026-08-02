import { DashboardShell, PageHeader } from "@/features/dashboard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";

export default async function ReportsPage() {
  return (
    <DashboardShell>
      <PageHeader
        eyebrow="Reports"
        title="What can I confidently share or print?"
        description="Structured tax summaries, savings opportunities, quarterly estimates, state comparison, and readiness notes."
      />
      <Card className="max-w-3xl rounded-lg">
        <CardHeader>
          <CardTitle>Reports are being rebuilt on the verified calculation path</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-muted-foreground">
          <p>
            Report generation is intentionally unavailable for now. The previous report path converted a demo-style tax profile into a document, which could present invented income, deductions, payments, or savings as taxpayer facts.
          </p>
          <p>
            Complete or review your canonical profile first. The dashboard shows a projected liability only when its legal facts are supported; it never presents that projection as a filed return, refund, or balance due.
          </p>
          <Button asChild variant="outline"><Link href="/dashboard">Review tax readiness</Link></Button>
        </CardContent>
      </Card>
    </DashboardShell>
  );
}
