import { requireAdminRole } from '@/lib/auth/require-admin';
import { Phase6IndependentReview } from '@/features/admin/components/phase6-independent-review';
import { Phase1HouseholdIndependentReview } from '@/features/admin/components/phase1-household-independent-review';
import { Phase2W2IndependentReview } from '@/features/admin/components/phase2-w2-independent-review';
import { Phase2W2QualifiedTipReview } from '@/features/admin/components/phase2-w2-qualified-tip-review';
import { Phase2Schedule1AMagiIndependentReview } from '@/features/admin/components/phase2-schedule1a-magi-independent-review';
import { Phase2Form4137QualifiedTipReview } from '@/features/admin/components/phase2-form4137-qualified-tip-review';
import { Phase2Form4137EmployerIdentityReview } from '@/features/admin/components/phase2-form4137-employer-identity-review';
import { Phase2Form4137Line1CReview } from '@/features/admin/components/phase2-form4137-line1c-review';
import { Phase2Form8919IndependentReview } from '@/features/admin/components/phase2-form8919-independent-review';
import { Phase2Schedule1ABusinessTipReview } from '@/features/admin/components/phase2-schedule1a-business-tip-review';
import { Phase2Schedule1ABusinessTipInventoryReview } from '@/features/admin/components/phase2-schedule1a-business-tip-inventory-review';
import { Phase3ReceiptsIndependentReview } from '@/features/admin/components/phase3-receipts-independent-review';
import { Phase3ScheduleFIndependentReview } from '@/features/admin/components/phase3-schedule-f-independent-review';
import { Phase3FarmK1InventoryReview } from '@/features/admin/components/phase3-farm-k1-inventory-review';
import { Phase3CrpPaymentTimingReview } from '@/features/admin/components/phase3-crp-payment-timing-review';
import { Phase3ScheduleSEIndependentReview } from '@/features/admin/components/phase3-schedule-se-independent-review';
import { Phase3ScheduleSEOptionalMethodHistoryReview } from '@/features/admin/components/phase3-schedule-se-optional-method-history-review';
import { Phase3Schedule1PartIIndependentReview } from '@/features/admin/components/phase3-schedule1-part-i-independent-review';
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
          <CardTitle>Phase 2 Form 8919 employer fact comparisons</CardTitle>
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
          <CardTitle>Phase 2 Schedule 1-A Part I MAGI comparisons</CardTitle>
          <CardDescription>
            Compare the four 2025 or draft 2026 MAGI addbacks with their checksum-linked source document. A match confirms transcription only and does not establish tax treatment, eligibility, or calculation approval. The 2026 form is draft-only.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase2Schedule1AMagiIndependentReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 2 W-2 qualified-tip amount and eligibility review</CardTitle>
          <CardDescription>
            Compare each positive W-2 qualified-tip amount with its separately linked checksum-bound tip record, then assess the occupation and statutory criteria. A current 2025 eligible candidate may pass only the W-2 tip eligibility gate; 2026 stays draft-only and no review authorizes filing or release.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase2W2QualifiedTipReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 2 Form 4137/W-2 employer EIN reconciliation</CardTitle>
          <CardDescription>
            Compare each active W-2 employer EIN with the corresponding Form 4137 source for tax years 2024–2026. The ledger stores digests and source links only. A match establishes employer identity transcription across these documents, not tip amount accuracy or calculation approval; 2026 remains draft-only.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase2Form4137EmployerIdentityReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 2 Form 4137 line 1(c) amount comparisons</CardTitle>
          <CardDescription>
            Compare every employer’s total cash and charge tips with the linked Form 4137 for 2024–2026, including explicit zero amounts. The reviewer records only a digest and source location; a match confirms transcription and does not decide tax treatment or authorize filing. The 2026 form is draft-only.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase2Form4137Line1CReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 2 Form 4137 qualified-tip comparisons</CardTitle>
          <CardDescription>
            Compare each positive employer-level qualified-tip subset with its checksum-linked source for 2025 or draft-only 2026. Form 4137 line 1(c) is total cash and charge tips; this review covers only the qualified subset reported for Schedule 1-A. A match does not determine statutory eligibility or authorize calculation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase2Form4137QualifiedTipReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 2 Schedule 1-A business-tip source comparisons</CardTitle>
          <CardDescription>
            Compare Schedule C line 31, business-level allocable deductions, and active Form 1099 facts with their exact checksum-linked sources, including explicit zero amounts. Separate business-level eligibility findings include a reviewer-transcribed net-income limit and require a current matching activity inventory and all source comparisons. 2025 tips require source records and applicable reporting; 2026 remains draft-only. Neither review calculates or authorizes a tax result. 2024 has no Schedule 1-A tip deduction.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase2Schedule1ABusinessTipReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 2 Schedule C/E/F activity inventory review</CardTitle>
          <CardDescription>
            Compare the owner-attested 2025 or draft 2026 list with its checksum-verified private workpaper. A match confirms only the submitted list against that document; it cannot prove that activities or tip sources were omitted, determine §224 eligibility, or authorize calculation.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase2Schedule1ABusinessTipInventoryReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 3 Schedule F independent source comparison</CardTitle>
          <CardDescription>
            Independently transcribe every reported Schedule F line from the owner-linked source document. The append-only digest review confirms transcription only; it does not calculate farm income or authorize tax calculation. 2026 remains draft-only.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase3ScheduleFIndependentReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 3 farm partnership Schedule K-1 inventory review</CardTitle>
          <CardDescription>
            Independently compare every listed partnership K-1, the owner’s complete-coverage assertion, and source locations against checksum-verified private documents for 2024–2026. A match cannot prove that no K-1 was omitted, determine partner-level adjustments or loss limits, or authorize a calculation; 2026 remains draft-only.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase3FarmK1InventoryReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 3 CRP payment timing and benefit-status review</CardTitle>
          <CardDescription>
            Independently transcribe receipt dates, person-level allocations, CRP amounts, and Social Security retirement or disability benefit status from owner-linked payment evidence for 2024–2026. A match confirms selected-source transcription only; annual Schedule F and K-1 totals remain to be reconciled before Schedule SE line 1b is determined. 2026 remains draft-only.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase3CrpPaymentTimingReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 3 Schedule SE reported-line review</CardTitle>
          <CardDescription>
            Independently transcribe Schedule SE lines 1a–13 and 15–17, the return recipient, Form 4361 checkbox, and reported optional-method selections from an owner-linked source for 2024–2026. A match confirms transcription only; farm and nonfarm optional-method eligibility, CRP taxability, source-schedule reconciliation, and self-employment tax remain undetermined. 2026 remains draft-only.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase3ScheduleSEIndependentReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 3 Schedule SE optional-method history review</CardTitle>
          <CardDescription>
            Independently compare prior-year Schedule SE line 4 or 4a actual earnings and optional-method indicators in the retained 1990–2025 source window. Annual matches confirm transcription only; pre-1990 lifetime use, missing returns, nonfiled-year earnings, election eligibility, and calculation approval remain unresolved. 2026 remains draft-only.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase3ScheduleSEOptionalMethodHistoryReview />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Phase 3 Schedule 1 Part I reported-amount review</CardTitle>
          <CardDescription>
            Independently transcribe all amount lines on Schedule 1 Part I, including farm income on line 6, from the owner-linked source for 2024–2026. This is amount-line evidence only; line 2b dates, line 4 checkboxes, line 8z descriptions, Part II adjustments, source completeness, income classification, and tax treatment remain outside this review. 2026 remains draft-only.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Phase3Schedule1PartIIndependentReview />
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
