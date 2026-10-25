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
            <section aria-labelledby="form1040-line-inventory-title" className="rounded-md border bg-muted/20 px-3 py-3">
              <h3 id="form1040-line-inventory-title" className="text-sm font-medium">
                Form 1040 line coverage · {taxYear}
              </h3>
              {readiness.form1040LineInventory.status === 'unsupported_year' ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  A tax-year-specific Form 1040 line inventory is not registered. No return line is calculated.
                </p>
              ) : (
                <>
                  {readiness.form1040LineInventory.status === 'draft_only' && (
                    <p className="mt-1 rounded-md border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-xs text-amber-900 dark:text-amber-200">
                      The IRS Form 1040 source is an early-release draft and is not for filing. All mapped lines remain unreconciled; no return amount is calculated.
                    </p>
                  )}
                  <p className="mt-1 text-xs text-muted-foreground">
                    {readiness.form1040LineInventory.unreconciledLineCount} of {readiness.form1040LineInventory.lineCount} amount lines are unreconciled. This dependency map does not calculate, approve, or permit amounts.
                  </p>
                  {readiness.form1040DependencyGraph.status === 'invalid_graph' && (
                    <p className="mt-2 rounded-md border border-destructive/40 bg-destructive/5 px-2 py-1.5 text-xs text-destructive">
                      The registered Form 1040 line graph has an invalid dependency mapping. No return amount is available.
                    </p>
                  )}
                  <details className="mt-2 text-sm">
                    <summary className="cursor-pointer text-muted-foreground">View dependency order and amount-line inputs</summary>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Form 1040 line order: {readiness.form1040DependencyGraph.topologicalLineOrder.join(' → ') || 'unavailable'}.
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {readiness.form1040DependencyGraph.formLineDependencyEdgeCount} line-to-line dependencies and {readiness.form1040DependencyGraph.declaredInputReferenceCount} unresolved input references. Required schedule and worksheet rules are not fully represented or validated.
                    </p>
                    {readiness.form1040LineInventory.excludedNonAmountLineSlots.length > 0 && (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Numbered slots excluded from monetary coverage: {readiness.form1040LineInventory.excludedNonAmountLineSlots
                          .map((slot) => `line ${slot.line} (${slot.label.toLowerCase()})`)
                          .join('; ')}.
                      </p>
                    )}
                    <ol className="mt-2 space-y-2 pl-5 text-muted-foreground">
                      {readiness.form1040LineInventory.lines.map((line) => (
                        <li key={line.line}>
                          <span className="font-medium text-foreground">Line {line.line}: {line.label}</span>
                          <span className="block text-xs">
                            Form 1040 prerequisites: {line.form1040LineDependencies.length > 0 ? line.form1040LineDependencies.map((dependency) => `line ${dependency}`).join(', ') : 'none'}
                          </span>
                          <span className="block text-xs">Needs: {line.inputs.join('; ')}</span>
                          <span className="block text-xs">
                            Phase {line.phaseDependencies.join(', ')} · {line.existingEvidence === 'narrow_review_only' ? 'narrow evidence only' : 'no released line path'} · not reconciled
                          </span>
                        </li>
                      ))}
                    </ol>
                    {readiness.form1040LineInventory.authority && (
                      <a
                        className="mt-3 inline-block text-xs underline"
                        href={readiness.form1040LineInventory.authority.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {readiness.form1040LineInventory.authority.title}
                      </a>
                    )}
                  </details>
                </>
              )}
            </section>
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
              <h3 id="phase2-form8919-review-title" className="text-sm font-medium">{taxYear} Form 8919 source comparisons</h3>
              {taxYear !== 2024 && taxYear !== 2025 ? (
                <p className="mt-1 text-xs text-muted-foreground">Form 8919 evidence intake and comparisons are available for tax years 2024 and 2025.</p>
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
            <section aria-labelledby="phase3-schedule-f-review-title" className="rounded-md border bg-muted/20 px-3 py-3">
              <h3 id="phase3-schedule-f-review-title" className="text-sm font-medium">
                Separate-account Schedule F source review · {taxYear}
              </h3>
              {readiness.phase3ScheduleFIndependentSourceReview.loadStatus === 'loaded' ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Latest farm statements {readiness.phase3ScheduleFIndependentSourceReview.latestStatementCount ?? 0}
                    {' · '}current source statements {readiness.phase3ScheduleFIndependentSourceReview.currentStatementCount ?? 0}
                    {' · '}independent reviews {readiness.phase3ScheduleFIndependentSourceReview.currentReviewCount ?? 0}
                    {' · '}matches {readiness.phase3ScheduleFIndependentSourceReview.currentMatchCount ?? 0}
                    {' · '}conflicts {readiness.phase3ScheduleFIndependentSourceReview.currentConflictCount ?? 0}
                    {' · '}unreconciled {readiness.phase3ScheduleFIndependentSourceReview.currentUnableToReconcileCount ?? 0}
                    {' · '}pending {readiness.phase3ScheduleFIndependentSourceReview.pendingReviewCount ?? 0}
                    {' · '}stale {readiness.phase3ScheduleFIndependentSourceReview.staleStatementCount ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Arithmetic candidates after independent matches {readiness.phase3ScheduleFIndependentSourceReview.arithmeticEvaluationCount ?? 0}
                    {' · '}line 9 matches {readiness.phase3ScheduleFIndependentSourceReview.line9ArithmeticMatchCount ?? 0}
                    {' / '}differences {readiness.phase3ScheduleFIndependentSourceReview.line9ArithmeticMismatchCount ?? 0}
                    {' / '}blocked {readiness.phase3ScheduleFIndependentSourceReview.line9ArithmeticBlockedCount ?? 0}
                    {' · '}line 33 matches {readiness.phase3ScheduleFIndependentSourceReview.line33ArithmeticMatchCount ?? 0}
                    {' / '}differences {readiness.phase3ScheduleFIndependentSourceReview.line33ArithmeticMismatchCount ?? 0}
                    {' / '}blocked {readiness.phase3ScheduleFIndependentSourceReview.line33ArithmeticBlockedCount ?? 0}
                    {' · '}raw line 34 matches {readiness.phase3ScheduleFIndependentSourceReview.rawLine34ArithmeticMatchCount ?? 0}
                    {' / '}differences {readiness.phase3ScheduleFIndependentSourceReview.rawLine34ArithmeticDifferenceCount ?? 0}
                    {' / '}blocked {readiness.phase3ScheduleFIndependentSourceReview.rawLine34ArithmeticBlockedCount ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Arithmetic checks compare reported line totals after a current independent transcription match. They do not resolve prior-year passive losses, loss limitations, tax treatment, Schedule SE, or Form 1040; verified facts remain 0 and calculation is not permitted.
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Farm partnership K-1 inventory: {readiness.phase3ScheduleFIndependentSourceReview.farmK1Inventory.currentStatus.replaceAll('_', ' ')}
                    {' · '}coverage {readiness.phase3ScheduleFIndependentSourceReview.farmK1Inventory.coverageStatus ?? 'not reported'}
                    {' · '}K-1 records {readiness.phase3ScheduleFIndependentSourceReview.farmK1Inventory.entryCount ?? 'unavailable'}
                    {' · '}farm classifications {readiness.phase3ScheduleFIndependentSourceReview.farmK1Inventory.farmEntryCount ?? 'unavailable'}
                    {' · '}source documents {readiness.phase3ScheduleFIndependentSourceReview.farmK1Inventory.sourceDocumentCount ?? 'unavailable'}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    The inventory match compares the submitted K-1 list to selected documents only; it cannot prove that no K-1 was omitted or that reported box 14 income is deductible. No K-1 amount is used in the return calculation.
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    CRP payment timing: {readiness.phase3ScheduleFIndependentSourceReview.crpPaymentTiming.currentStatus.replaceAll('_', ' ')}
                    {' · '}coverage {readiness.phase3ScheduleFIndependentSourceReview.crpPaymentTiming.coverageStatus ?? 'not reported'}
                    {' · '}events {readiness.phase3ScheduleFIndependentSourceReview.crpPaymentTiming.eventCount ?? 'unavailable'}
                    {' · '}unresolved dates {readiness.phase3ScheduleFIndependentSourceReview.crpPaymentTiming.unresolvedDateCount ?? 'unavailable'}
                    {' · '}unresolved amounts {readiness.phase3ScheduleFIndependentSourceReview.crpPaymentTiming.unresolvedAmountCount ?? 'unavailable'}
                    {' · '}unresolved benefit status {readiness.phase3ScheduleFIndependentSourceReview.crpPaymentTiming.unresolvedBenefitStatusCount ?? 'unavailable'}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    CRP source amounts: Schedule F {readiness.phase3ScheduleFIndependentSourceReview.crpPaymentTiming.sourceAmountReconciliation.scheduleFStatus.replaceAll('_', ' ')}; K-1 {readiness.phase3ScheduleFIndependentSourceReview.crpPaymentTiming.sourceAmountReconciliation.k1Status.replaceAll('_', ' ')}. Schedule F line 4b is only an upper bound because it includes other agricultural payments. Schedule SE line 1b and all downstream amounts remain undetermined; calculation is not permitted.
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  Schedule F source review is {readiness.phase3ScheduleFIndependentSourceReview.loadStatus}; no farm amount is available.
                </p>
              )}
              {readiness.phase3ScheduleFIndependentSourceReview.sourceState === 'draft_only' && (
                <p className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-xs text-amber-900 dark:text-amber-200">
                  The 2026 Schedule F form and instructions are draft-only and are not for filing.
                </p>
              )}
              {readiness.phase3ScheduleFIndependentSourceReview.farmK1Inventory.sourceState === 'draft_only' && (
                <p className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-xs text-amber-900 dark:text-amber-200">
                  The 2026 Schedule K-1 is draft-only, and 2026 partner instructions are not available. No K-1 tax treatment is supported for that year.
                </p>
              )}
            </section>
            <section aria-labelledby="phase3-schedule-se-review-title" className="rounded-md border bg-muted/20 px-3 py-3">
              <h3 id="phase3-schedule-se-review-title" className="text-sm font-medium">
                Separate-account Schedule SE reported-line review · {taxYear}
              </h3>
              {readiness.phase3ScheduleSEReportedFacts.loadStatus === 'loaded' ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Latest recipient statements {readiness.phase3ScheduleSEReportedFacts.latestStatementCount ?? 0}
                    {' · '}current source statements {readiness.phase3ScheduleSEReportedFacts.currentStatementCount ?? 0}
                    {' · '}independent comparisons {readiness.phase3ScheduleSEReportedFacts.currentReviewCount ?? 0}
                    {' · '}matches {readiness.phase3ScheduleSEReportedFacts.currentMatchCount ?? 0}
                    {' · '}conflicts {readiness.phase3ScheduleSEReportedFacts.currentConflictCount ?? 0}
                    {' · '}unable to reconcile {readiness.phase3ScheduleSEReportedFacts.currentUnableToReconcileCount ?? 0}
                    {' · '}pending {readiness.phase3ScheduleSEReportedFacts.pendingReviewCount ?? 0}
                    {' · '}stale {readiness.phase3ScheduleSEReportedFacts.staleStatementCount ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Unresolved amount lines {readiness.phase3ScheduleSEReportedFacts.unresolvedLineCount ?? 0}
                    {' · '}unresolved recipient {readiness.phase3ScheduleSEReportedFacts.unresolvedRecipientCount ?? 0}
                    {' · '}unresolved farm/nonfarm optional-method election facts {readiness.phase3ScheduleSEReportedFacts.unresolvedOptionalMethodCount ?? 0}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  Schedule SE source review is {readiness.phase3ScheduleSEReportedFacts.loadStatus}; no reported line amount is available.
                </p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                Independent matching confirms transcription only. It does not establish Schedule SE income classification, CRP taxability or payment-period allocation, optional-method eligibility/history, or tax calculation; verified return facts remain 0.
              </p>
              {readiness.phase3ScheduleSEReportedFacts.sourceState === 'draft_only' && (
                <p className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-xs text-amber-900 dark:text-amber-200">
                  The 2026 Schedule SE form and instructions are draft-only and are not for filing.
                </p>
              )}
            </section>
            <section aria-labelledby="phase3-schedule1-part-i-review-title" className="rounded-md border bg-muted/20 px-3 py-3">
              <h3 id="phase3-schedule1-part-i-review-title" className="text-sm font-medium">
                Separate-account Schedule 1 Part I/II source review · {taxYear}
              </h3>
              {readiness.phase3Schedule1PartIReportedFacts.loadStatus === 'loaded' ? (
                <>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Latest recipient statements {readiness.phase3Schedule1PartIReportedFacts.latestStatementCount ?? 0}
                    {' · '}current source statements {readiness.phase3Schedule1PartIReportedFacts.currentStatementCount ?? 0}
                    {' · '}independent comparisons {readiness.phase3Schedule1PartIReportedFacts.currentReviewCount ?? 0}
                    {' · '}matches {readiness.phase3Schedule1PartIReportedFacts.currentMatchCount ?? 0}
                    {' · '}conflicts {readiness.phase3Schedule1PartIReportedFacts.currentConflictCount ?? 0}
                    {' · '}unable to reconcile {readiness.phase3Schedule1PartIReportedFacts.currentUnableToReconcileCount ?? 0}
                    {' · '}pending {readiness.phase3Schedule1PartIReportedFacts.pendingReviewCount ?? 0}
                    {' · '}stale {readiness.phase3Schedule1PartIReportedFacts.staleStatementCount ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Unresolved Part I amount lines {readiness.phase3Schedule1PartIReportedFacts.unresolvedLineCount ?? 0}
                    {' · '}unresolved Part II adjustment lines {readiness.phase3Schedule1PartIReportedFacts.unresolvedAdjustmentCount ?? 0}
                    {' · '}unresolved recipient {readiness.phase3Schedule1PartIReportedFacts.unresolvedRecipientCount ?? 0}
                    {' · '}unresolved Form 1099-K header, date, annual checkbox, SSN-status, or 8z/24z detail facts {readiness.phase3Schedule1PartIReportedFacts.unresolvedSupplementalFactCount ?? 0}
                  </p>
                </>
              ) : (
                <p className="mt-1 text-xs text-muted-foreground">
                  Schedule 1 source review is {readiness.phase3Schedule1PartIReportedFacts.loadStatus}; no reported amount is available.
                </p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                Independent matching covers the Form 1099-K header amount, reported Part I/II amounts, and listed annual form fields only. It does not establish attached-source completeness, eligibility, income classification, Schedule 1 tax treatment, or Form 1040 reconciliation; line 19b SSN values are not stored or checked. Verified return facts remain 0 and calculation is not permitted.
              </p>
              {readiness.phase3Schedule1PartIReportedFacts.sourceState === 'draft_only' && (
                <p className="mt-2 rounded-md border border-amber-500/40 bg-amber-500/5 px-2 py-1.5 text-xs text-amber-900 dark:text-amber-200">
                  The 2026 Schedule 1 form is draft-only and is not for filing.
                </p>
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
