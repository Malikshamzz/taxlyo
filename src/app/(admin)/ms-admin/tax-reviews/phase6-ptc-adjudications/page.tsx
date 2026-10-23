import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Phase6PtcAdjudication } from '@/features/admin/components/phase6-ptc-adjudication';
import { requireAdminRole } from '@/lib/auth/require-admin';

export const metadata = {
  title: '2025 Form 8962 Review | Taxlyo Admin',
  description: 'Record independently reviewed 2025 Form 8962 facts after current source checks.',
};

export default async function Page() {
  await requireAdminRole(['tax-reviewer']);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">2025 Form 8962 reviewer adjudication</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Resolve a current Form 1095-A claim, confirm the source gate, and record the bounded Form 8962 facts.
        </p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>Reviewed facts</CardTitle>
          <CardDescription>
            Access is limited to tax reviewers. The profile owner is resolved on the server from the selected current claim, and the reviewer cannot review their own claim.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase6PtcAdjudication />
        </CardContent>
      </Card>
    </div>
  );
}
