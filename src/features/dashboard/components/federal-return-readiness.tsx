import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import type { FederalReturnReadiness } from '@/engines/tax/accuracy/federal-return-readiness';
import { PHASE3_COGS_WORKPAPER_FIELDS } from '@/engines/tax/accuracy/phase3-cogs-workpaper-contract';

const phaseTitles: Readonly<Record<1 | 2 | 3 | 4 | 5 | 6, string>> = {
  1: 'Identity, filing status, and household',
  2: 'W-2 wages and payroll',
  3: 'Schedule C and self-employment',
  4: 'Adjustments to income',
  5: 'Itemized deductions',
  6: 'Federal credits',
};

export function FederalReturnReadiness({
  readiness,
  taxYear,
}: {
  readiness: FederalReturnReadiness | null;
  taxYear: number;
}) {
  const phaseBlockers = new Set(readiness?.phases.flatMap((phase) => phase.blockers) ?? []);
  const returnWideBlockers = readiness?.blockers.filter((blocker) => !phaseBlockers.has(blocker)) ?? [];

  return (
    <Card aria-labelledby="federal-return-readiness-title">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle id="federal-return-readiness-title">Federal return readiness · {taxYear}</CardTitle>
          {readiness ? (
            <span className="rounded-full border px-2.5 py-1 text-xs font-medium capitalize">
              {readiness.status.replace('_', ' ')}
            </span>
          ) : (
            <span className="rounded-full border px-2.5 py-1 text-xs font-medium">Unavailable</span>
          )}
        </div>
        <CardDescription>
          This review does not calculate a federal tax liability, refund, or balance due. Zero persisted records do not establish that no taxable activity occurred.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!readiness ? (
          <p className="rounded-md border bg-background px-3 py-2 text-sm text-muted-foreground">
            Owner-scoped return facts could not be loaded. No filing amount is available.
          </p>
        ) : (
          <>
            <ol className="grid gap-2 md:grid-cols-2">
              {readiness.phases.map((phase) => (
                <li key={phase.phase} className="rounded-md border bg-background px-3 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">Phase {phase.phase}: {phaseTitles[phase.phase]}</p>
                      <p className="mt-1 text-xs capitalize text-muted-foreground">
                        {phase.status.replace('_', ' ')}
                        {phase.persistedRecordCount === null ? ' · record count unavailable' : ` · ${phase.persistedRecordCount} persisted record(s)`}
                      </p>
                    </div>
                    {phase.blockers.length > 0 && (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {phase.blockers.length} blocker(s)
                      </span>
                    )}
                  </div>
                  {phase.blockers.length > 0 && (
                    <details className="mt-3 text-sm">
                      <summary className="cursor-pointer text-muted-foreground">Review blockers</summary>
                      <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                        {phase.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
                      </ul>
                    </details>
                  )}
                </li>
              ))}
            </ol>
            <section aria-labelledby="phase1-household-review-title" className="rounded-md border bg-muted/20 px-3 py-3">
              <h3 id="phase1-household-review-title" className="text-sm font-medium">
                Separate-account household comparisons · {taxYear}
              </h3>
              {readiness.phase1IndependentSourceReview.loadStatus === 'loaded' ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Household rows: {readiness.phase1IndependentSourceReview.currentHouseholdMemberCount ?? 0}
                    {' · '}linked documents {readiness.phase1IndependentSourceReview.linkedHouseholdSourceCount ?? 0}
                    {' · '}current field comparisons {readiness.phase1IndependentSourceReview.currentComparisonCount ?? 0}
                    {' · '}matches {readiness.phase1IndependentSourceReview.currentMatchCount ?? 0}
                    {' · '}conflicts {readiness.phase1IndependentSourceReview.currentConflictCount ?? 0}
                    {' · '}unreconciled {readiness.phase1IndependentSourceReview.currentUnreconciledCount ?? 0}
                    {' · '}stale {readiness.phase1IndependentSourceReview.staleComparisonCount ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    These selected scalar comparisons are evidence only. They do not verify identity or eligibility; verified return facts remain 0 and calculation is not permitted.
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  Phase 1 household comparison history is unavailable. No independent comparison evidence was used.
                </p>
              )}
            </section>
            <section aria-labelledby="phase2-w2-review-title" className="rounded-md border bg-muted/20 px-3 py-3">
              <h3 id="phase2-w2-review-title" className="text-sm font-medium">
                Separate-account W-2 box comparisons · {taxYear}
              </h3>
              {readiness.phase2W2IndependentSourceReview.loadStatus === 'loaded' ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Linked W-2 documents {readiness.phase2W2IndependentSourceReview.linkedW2SourceCount ?? 0}
                    {' · '}current field comparisons {readiness.phase2W2IndependentSourceReview.currentComparisonCount ?? 0}
                    {' · '}matches {readiness.phase2W2IndependentSourceReview.currentMatchCount ?? 0}
                    {' · '}conflicts {readiness.phase2W2IndependentSourceReview.currentConflictCount ?? 0}
                    {' · '}unreconciled {readiness.phase2W2IndependentSourceReview.currentUnreconciledCount ?? 0}
                    {' · '}stale {readiness.phase2W2IndependentSourceReview.staleComparisonCount ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Selected box comparisons are evidence only. They do not establish compensation treatment or payroll-tax accuracy; verified return facts remain 0 and calculation is not permitted.
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  Phase 2 W-2 comparison history is unavailable. No independent comparison evidence was used.
                </p>
              )}
            </section>
            <section aria-labelledby="phase2-form8919-review-title" className="rounded-md border bg-muted/20 px-3 py-3">
              <h3 id="phase2-form8919-review-title" className="text-sm font-medium">2025 Form 8919 source comparisons</h3>
              {taxYear !== 2025 ? (
                <p className="mt-1 text-xs text-muted-foreground">Form 8919 evidence intake and comparisons are limited to tax year 2025.</p>
              ) : readiness.phase2Form8919IndependentSourceReview.loadStatus === 'loaded' ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Linked documents {readiness.phase2Form8919IndependentSourceReview.linkedSourceCount ?? 0}
                    {' · '}current field comparisons {readiness.phase2Form8919IndependentSourceReview.currentComparisonCount ?? 0}
                    {' · '}matches {readiness.phase2Form8919IndependentSourceReview.currentMatchCount ?? 0}
                    {' · '}conflicts {readiness.phase2Form8919IndependentSourceReview.currentConflictCount ?? 0}
                    {' · '}unreconciled {readiness.phase2Form8919IndependentSourceReview.currentUnreconciledCount ?? 0}
                    {' · '}stale {readiness.phase2Form8919IndependentSourceReview.staleComparisonCount ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Selected comparisons check transcription only. They do not establish worker status, IRS agreement, eligibility, tax treatment, or payroll-tax accuracy; verified return facts remain 0 and calculation is not permitted.
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">Form 8919 comparison history is unavailable. No independent comparison evidence was used.</p>
              )}
            </section>
            <section aria-labelledby="phase3-receipts-review-title" className="rounded-md border bg-muted/20 px-3 py-3">
              <h3 id="phase3-receipts-review-title" className="text-sm font-medium">
                Separate-account Schedule C source comparisons · {taxYear}
              </h3>
              {readiness.phase3ReceiptIndependentSourceReview.loadStatus === 'loaded' ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Linked receipt documents {readiness.phase3ReceiptIndependentSourceReview.linkedReceiptSourceCount ?? 0}
                    {' · '}current field comparisons {readiness.phase3ReceiptIndependentSourceReview.currentComparisonCount ?? 0}
                    {' · '}matches {readiness.phase3ReceiptIndependentSourceReview.currentMatchCount ?? 0}
                    {' · '}conflicts {readiness.phase3ReceiptIndependentSourceReview.currentConflictCount ?? 0}
                    {' · '}unreconciled {readiness.phase3ReceiptIndependentSourceReview.currentUnreconciledCount ?? 0}
                    {' · '}stale {readiness.phase3ReceiptIndependentSourceReview.staleComparisonCount ?? 0}
                  </p>
                  {taxYear === 2025 && (
                    <>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Part III workpapers {readiness.phase3ReceiptIndependentSourceReview.cogsWorkpaperReportedRecordCount ?? 0}
                        {' · '}complete {readiness.phase3ReceiptIndependentSourceReview.cogsWorkpaperCompleteRecordCount ?? 0}
                        {' · '}incomplete {readiness.phase3ReceiptIndependentSourceReview.cogsWorkpaperIncompleteRecordCount ?? 0}
                        {' · '}current Part III matches {readiness.phase3ReceiptIndependentSourceReview.cogsWorkpaperCurrentMatchCount ?? 0}
                        {' / '}{(readiness.phase3ReceiptIndependentSourceReview.cogsWorkpaperReportedRecordCount ?? 0) * PHASE3_COGS_WORKPAPER_FIELDS.length}
                      </p>
                      {readiness.phase3ReceiptIndependentSourceReview.cogsArithmeticReviewStatus === 'loaded' ? (
                        <>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Part III arithmetic evaluations {readiness.phase3ReceiptIndependentSourceReview.cogsArithmeticInvocationCount ?? 0}
                            {' · '}line 42 candidates {readiness.phase3ReceiptIndependentSourceReview.cogsLine42CandidateCount ?? 0}
                            {' · '}matches {readiness.phase3ReceiptIndependentSourceReview.cogsLine42MatchCount ?? 0}
                            {' · '}differences {readiness.phase3ReceiptIndependentSourceReview.cogsLine42MismatchCount ?? 0}
                            {' · '}blocked {readiness.phase3ReceiptIndependentSourceReview.cogsArithmeticBlockedCount ?? 0}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            This comparison checks reported Part III arithmetic against Schedule C line 4. Candidate amounts stay server-side; results remain review-only and are not used in Form 1040 calculations.
                          </p>
                        </>
                      ) : (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Part III arithmetic review is {readiness.phase3ReceiptIndependentSourceReview.cogsArithmeticReviewStatus ?? 'unavailable'}; no candidate amount is used in Form 1040 calculations.
                        </p>
                      )}
                    </>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    These field comparisons do not establish receipt completeness, information-return classification, inventory treatment, expense treatment, Schedule C net profit, or Schedule SE tax. Verified return facts remain 0 and calculation is not permitted.
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  Phase 3 Schedule C receipt comparison history is unavailable. No independent comparison evidence was used.
                </p>
              )}
            </section>
            <section aria-labelledby="phase45-source-review-title" className="rounded-md border bg-muted/20 px-3 py-3">
              <h3 id="phase45-source-review-title" className="text-sm font-medium">
                Separate-account business recipient, Schedule 1, and Schedule A source comparisons · {taxYear}
              </h3>
              {readiness.phase45IndependentSourceReview.loadStatus === 'loaded' ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Linked Phase 3/4/5 documents {readiness.phase45IndependentSourceReview.linkedSourceCount ?? 0}
                    {' · '}current field comparisons {readiness.phase45IndependentSourceReview.currentComparisonCount ?? 0}
                    {' · '}matches {readiness.phase45IndependentSourceReview.currentMatchCount ?? 0}
                    {' · '}conflicts {readiness.phase45IndependentSourceReview.currentConflictCount ?? 0}
                    {' · '}unreconciled {readiness.phase45IndependentSourceReview.currentUnreconciledCount ?? 0}
                    {' · '}stale {readiness.phase45IndependentSourceReview.staleComparisonCount ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Field matches are evidence only; they do not establish legal business ownership or tax attribution, eligibility, tax treatment, worksheet limits, or return lines. Verified return facts remain 0 and calculation is not permitted.
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  Phase 3/4/5 source comparison history is unavailable. No independent comparison evidence was used.
                </p>
              )}
            </section>
            <section aria-labelledby="phase6-1095a-review-title" className="rounded-md border bg-muted/20 px-3 py-3">
              <h3 id="phase6-1095a-review-title" className="text-sm font-medium">
                Separate-account Form 1095-A comparisons · 2025
              </h3>
              {readiness.phase6IndependentSourceReview.loadStatus === 'loaded' ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {readiness.phase6IndependentSourceReview.currentComparisonCount ?? 'Unavailable'} of {readiness.phase6IndependentSourceReview.requiredComparisonCount ?? 'unavailable'} required field comparisons
                    {' · '}pending {readiness.phase6IndependentSourceReview.pendingComparisonCount ?? 'unavailable'}
                    {' · '}matches {readiness.phase6IndependentSourceReview.currentMatchCount ?? 0}
                    {' · '}conflicts {readiness.phase6IndependentSourceReview.currentConflictCount ?? 0}
                    {' · '}unreconciled {readiness.phase6IndependentSourceReview.currentUnreconciledCount ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Structured claims in this workflow: {readiness.phase6IndependentSourceReview.currentStructuredClaimCount ?? 0}. V2 statements include 20 Part II line comparisons; legacy statements include only Part III and remain incomplete. The count covers submitted statements only and cannot establish that every Marketplace form or continuation sheet was provided. Person links do not establish tax-family membership. These comparisons are evidence only; verified return facts remain 0 and calculation is not permitted.
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  2025 Form 1095-A comparison history is unavailable. No independent comparison evidence was used.
                </p>
              )}
            </section>
            <section aria-labelledby="phase6-ptc-adjudication-title" className="rounded-md border bg-muted/20 px-3 py-3">
              <h3 id="phase6-ptc-adjudication-title" className="text-sm font-medium">
                Form 8962 Premium Tax Credit reviewer evidence · 2025
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Review status {readiness.phase6PtcAdjudicationReview.reviewStatus.replaceAll('_', ' ')}
                {' · '}ledger {readiness.phase6PtcAdjudicationReview.loadStatus}
                {' · '}verified return facts {readiness.phase6PtcAdjudicationReview.verifiedFactCount}
                {' · '}calculation permitted {readiness.phase6PtcAdjudicationReview.calculationPermitted ? 'yes' : 'no'}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                A current status means the latest reviewer fact package still matches the active 2025 Form 1095-A reports, source comparisons, and linked source bytes. It does not establish legal eligibility or release a Premium Tax Credit amount into Form 1040.
              </p>
              {readiness.phase6PtcAdjudicationReview.blockers.length > 0 && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-muted-foreground">Review notes</summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                    {readiness.phase6PtcAdjudicationReview.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
                  </ul>
                </details>
              )}
            </section>
            <section aria-labelledby="phase6-dependent-readiness-title" className="rounded-md border bg-muted/20 px-3 py-3">
              <h3 id="phase6-dependent-readiness-title" className="text-sm font-medium">
                Phase 6 dependent-fact readiness · {taxYear}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                {readiness.phase6DependentFactsReadiness.reportedDependentCount ?? 'Unavailable'} reported household dependents
                {' · '}{readiness.phase6DependentFactsReadiness.resolverResultCount ?? 'unavailable'} family-resolver results
                {' · '}resolver classifications: qualifying child {readiness.phase6DependentFactsReadiness.resolverQualifyingChildCount ?? 'unavailable'}, qualifying relative {readiness.phase6DependentFactsReadiness.resolverQualifyingRelativeCount ?? 'unavailable'}, not qualified {readiness.phase6DependentFactsReadiness.resolverNotQualifiedCount ?? 'unavailable'}, needs review {readiness.phase6DependentFactsReadiness.resolverNeedsReviewCount ?? 'unavailable'}
                {' · '}reported dependents without exactly one resolver result {readiness.phase6DependentFactsReadiness.unmatchedDependentCount ?? 'unavailable'}
                {' · '}one-to-one member mapping {readiness.phase6DependentFactsReadiness.oneToOneMemberMapping === null
                  ? 'unavailable'
                  : readiness.phase6DependentFactsReadiness.oneToOneMemberMapping ? 'yes' : 'no'}
                {' · '}independently reviewed dependent findings {readiness.phase6DependentFactsReadiness.independentlyReviewedDependentCount}
                {' · '}status {readiness.phase6DependentFactsReadiness.status.replaceAll('_', ' ')}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                These aggregate counts do not select return dependents or establish eligibility for the Child Tax Credit, Credit for Other Dependents, EITC, dependent-care credits, or Form 8962 tax-family membership. No dependent-credit input or amount is released; calculation is not permitted.
              </p>
            </section>
            {returnWideBlockers.length > 0 && (
              <details className="rounded-md border px-3 py-3 text-sm">
                <summary className="cursor-pointer font-medium">Return-wide facts and evidence blockers ({returnWideBlockers.length})</summary>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
                  {returnWideBlockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
                </ul>
              </details>
            )}
            <p className="text-xs text-muted-foreground">
              Calculation permitted: no · Verified return facts: {readiness.sourceEvidence.verifiedFactCount}
              {' · '}Source artifacts: {readiness.sourceEvidence.loadStatus}
              {' · '}{readiness.sourceEvidence.linkedArtifactCount === null
                ? 'linked count unavailable'
                : `${readiness.sourceEvidence.linkedArtifactCount} linked`}
              {' · '}Evidence status: {readiness.sourceEvidence.reviewStatus.replaceAll('_', ' ')}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
