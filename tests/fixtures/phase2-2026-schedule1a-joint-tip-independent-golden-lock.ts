import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type { FederalW2Schedule1A2026DraftTipCandidateInput } from '@/engines/tax/accuracy/federal-w2-accuracy';

const input: FederalW2Schedule1A2026DraftTipCandidateInput = deepFreeze({
  filingStatus: 'married_jointly',
  schedule1AMagiPartI: {
    form1040Line11bCents: 30_100_000,
    puertoRicoExcludedIncomeCents: 0,
    form2555Line45Cents: 0,
    form2555Line50Cents: 0,
    form4563Line15Cents: 0,
    reviewId: 'source-review-joint-magi-2026-001',
  },
  qualifiedBusinessTipsCents: 0,
  businessTipReviewId: 'source-review-joint-business-tips-zero-2026-001',
  employerRows: [
    {
      recipient: 'primary',
      employerId: 'primary-employer-a',
      employerName: 'Willow Grove Dining LLC',
      employerEin: '111223333',
      w2Box12CodeTpReportedTipsCents: 110_000,
      qualifiedTipsIncludedInW2Box12CodeTpCents: 100_000,
      form4137Line1ColumnCReportedTipsCents: 120_000,
      qualifiedTipsIncludedInForm4137Line1ColumnCCents: 90_000,
      sourceReviewId: 'source-review-primary-employer-a-2026-001',
      eligibilityReviewId: 'eligibility-review-primary-employer-a-2026-001',
    },
    {
      recipient: 'spouse',
      employerId: 'spouse-employer-b',
      employerName: 'Northstar Resort Inc',
      employerEin: '444556666',
      w2Box12CodeTpReportedTipsCents: 210_000,
      qualifiedTipsIncludedInW2Box12CodeTpCents: 200_000,
      form4137Line1ColumnCReportedTipsCents: 220_000,
      qualifiedTipsIncludedInForm4137Line1ColumnCCents: 150_000,
      sourceReviewId: 'source-review-spouse-employer-b-2026-001',
      eligibilityReviewId: 'eligibility-review-spouse-employer-b-2026-001',
    },
  ],
});

const lockBody = {
  id: 'PH2-GOLD-SCHEDULE1A-2026-DRAFT-JOINT-TIPS-001',
  taxYear: 2026,
  status: 'draft-candidate-only' as const,
  sourceAuthorities: [
    {
      id: 'irs.schedule-1-a.additional-deductions.2026-draft',
      sha256: 'e22aec7feb2f5b734e16ee74d70acfdfdc0d66a5292f69cf0ced3b87543d95ac',
      immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/f1040s1a--2026-draft.pdf',
      locator: 'Part II caution for spouses; lines 4a–4e joint employee rows; lines 10–15 MAGI phaseout.',
    },
    {
      id: 'irs.treasury-reg.1.224-1.final.2026',
      sha256: '7a424e393915da2218968067bcd0a1c1ab758e13102c07796e2ca37a4b1f6cb0',
      immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/irb26-18.pdf',
      locator: 'Qualified-tip deduction cap and MAGI phaseout under final 26 C.F.R. §1.224-1.',
    },
  ],
  independentDerivation: 'The taxpayer employer row uses the greater of $1,000 W-2 code TP qualified tips and $900 qualified tips included in Form 4137 line 1(c), producing $1,000. The spouse row uses the greater of $2,000 and $1,500, producing $2,000. Joint line 5 is $3,000 and line 9 is $3,000. Schedule 1-A Part I line 3 MAGI of $301,000 is exactly $1,000 above the $300,000 joint threshold, so line 13 is one whole thousand and line 14 is $100. Candidate line 15 is $2,900. The IRS draft says the deduction is available to married taxpayers only if they file jointly; all amounts remain a draft candidate and are blocked from tax outputs.',
  input,
  expected: {
    employerRows: [
      { recipient: 'primary', employerId: 'primary-employer-a', employerName: 'Willow Grove Dining LLC', employerEin: '111223333', qualifiedW2TipsCents: 100_000, qualifiedForm4137Line1ColumnCTipsCents: 90_000, worksheetCandidateCents: 100_000 },
      { recipient: 'spouse', employerId: 'spouse-employer-b', employerName: 'Northstar Resort Inc', employerEin: '444556666', qualifiedW2TipsCents: 200_000, qualifiedForm4137Line1ColumnCTipsCents: 150_000, worksheetCandidateCents: 200_000 },
    ],
    candidateLines: [
      { line: '1', amountCents: 30_100_000 },
      { line: '2a', amountCents: 0 },
      { line: '2b', amountCents: 0 },
      { line: '2c', amountCents: 0 },
      { line: '2d', amountCents: 0 },
      { line: '2e', amountCents: 0 },
      { line: '3', amountCents: 30_100_000 },
      { line: '4a', amountCents: 100_000 },
      { line: '4b', amountCents: 200_000 },
      { line: '5', amountCents: 300_000 },
      { line: '7', amountCents: 0 },
      { line: '8', amountCents: 300_000 },
      { line: '9', amountCents: 300_000 },
      { line: '10', amountCents: 30_100_000 },
      { line: '11', amountCents: 30_000_000 },
      { line: '12', amountCents: 100_000 },
      { line: '13', wholeThousands: 1 },
      { line: '14', amountCents: 10_000 },
      { line: '15', amountCents: 290_000 },
    ],
  },
} as const;

export const PHASE2_2026_SCHEDULE1A_JOINT_TIP_GOLDEN_LOCK = deepFreeze({
  ...lockBody,
  fixtureFingerprint: 'fnv1a-32:cf1c6fad',
});
