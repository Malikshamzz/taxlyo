import { requireAdminRole } from '@/lib/auth/require-admin';
import { Phase6IndependentReview } from '@/features/admin/components/phase6-independent-review';
import { Phase1HouseholdIndependentReview } from '@/features/admin/components/phase1-household-independent-review';
import { Phase2W2IndependentReview } from '@/features/admin/components/phase2-w2-independent-review';
import { Phase2Form8919IndependentReview } from '@/features/admin/components/phase2-form8919-independent-review';
import { Phase3ReceiptsIndependentReview } from '@/features/admin/components/phase3-receipts-independent-review';
import { Phase45IndependentReview } from '@/features/admin/components/phase45-independent-review';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export const metadata = {
  title: 'Tax Source Reviews | Taxlyo Admin',
  description: 'Independently compare reported tax facts with private source documents.',
};

export default async function Page() {
  await requireAdminRole(['tax-reviewer']);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Tax source reviews</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Independently compare selected reported tax facts with their linked private source documents.
        </p>
      </header>
      <Card>
        <CardHeader>
          <CardTitle>Phase 1 household source comparison</CardTitle>
          <CardDescription>
            Compare supported scalar household facts with a linked source for tax years 2024–2026. Nested temporary-absence, kidnapping, competing-claimant, and §152(e) evidence remains outside this queue. A comparison is not an eligibility determination or calculation approval.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase1HouseholdIndependentReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 2 2025 Form 8919 employer fact comparisons</CardTitle>
          <CardDescription>
            Compare selected filed Form 8919 firm names, identification numbers, reason-code facts, dates, confirmations, and wage amounts with a checksum-linked source. Raw observations are not retained; a match does not determine worker status, establish IRS agreement, or authorize calculation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase2Form8919IndependentReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 2 Form W-2 box comparisons</CardTitle>
          <CardDescription>
            Compare boxes 1–8 from a taxpayer-linked W-2 source for tax years 2024–2026. The comparison checks source amounts only; it does not review compensation classifications or authorize calculation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase2W2IndependentReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 3 Schedule C receipt comparisons</CardTitle>
          <CardDescription>
            Compare the nine persisted Schedule C receipt amounts with their linked source documents for tax years 2024–2026. This field-level check does not establish completeness, information-return classification, deduction treatment, net profit, or tax calculation readiness.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase3ReceiptsIndependentReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 3/4/5 business recipient, Schedule 1, and Schedule A comparisons</CardTitle>
          <CardDescription>
            Compare a business recipient claim and allowlisted persisted adjustment or itemized-deduction fields with their checksum-linked sources. A matched field remains reported evidence and does not establish legal business ownership, tax attribution, eligibility, calculation treatment, worksheet completion, or return-line reconciliation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase45IndependentReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>2025 Premium Tax Credit source queue</CardTitle>
          <CardDescription>
            Access is limited to accounts explicitly assigned the tax-reviewer role. Each review must be performed by an account other than the taxpayer. This access role does not itself certify professional credentials or tax treatment authority.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase6IndependentReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>2025 Form 8962 reviewer adjudication</CardTitle>
          <CardDescription>
            After every current Form 1095-A source comparison matches, record the reviewed Form 8962 facts in a separate append-only ledger. The fact package is checked against the 2025 worksheet kernel, but this screen does not calculate or release a tax result.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/ms-admin/tax-reviews/phase6-ptc-adjudications"
            className="inline-flex min-h-9 items-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Open Form 8962 adjudication
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
