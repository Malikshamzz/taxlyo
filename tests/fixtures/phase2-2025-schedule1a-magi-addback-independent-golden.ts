import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import { FEDERAL_W2_PHASE2_SCENARIO_DRAFTS } from '@/engines/tax/accuracy/federal-w2-scenario-inputs';
import type { FederalW2AccuracyInput } from '@/engines/tax/accuracy/federal-w2-accuracy';

const baseScenario = FEDERAL_W2_PHASE2_SCENARIO_DRAFTS.find(({ id }) => id === 'FED-W2-047');
if (!baseScenario) throw new Error('The independent Schedule 1-A MAGI fixture needs the reviewed FED-W2-047 source facts.');

const input: FederalW2AccuracyInput = deepFreeze({
  ...baseScenario.input,
  schedule1AMagiAddbacks: {
    puertoRicoExcludedIncomeCents: 8_100_000,
    form2555Line45Cents: 0,
    form2555Line50Cents: 0,
    form4563Line15Cents: 0,
  },
});

const lockBody = {
  id: 'PH2-GOLD-SCHEDULE1A-2025-PART-I-MAGI-ADDBACK-001',
  taxYear: 2025,
  sourceAuthorities: [
    {
      id: 'irs.schedule-1-a.additional-deductions.2025',
      sha256: '64f97b38ff4218e2f188fd55a8aab7043556687487c82bbefe0b6dd1a956ecd4',
      immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1040s1a--2025.pdf',
      locator: 'Part I lines 1–3 and Part II lines 8–13; line 8 uses Part I line 3 MAGI.',
    },
    {
      id: 'irs.form-1040-instructions.2025',
      sha256: '482e9c487c608f1bbeaceef35bc3c0933e8b35443cfff447e4279d590468364a',
      immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040gi--2025.pdf',
      locator: 'Instructions for Schedule 1-A, Part I: use Form 1040 line 11b when no Puerto Rico excluded income or Form 2555/4563 applies; otherwise complete lines 2a–2e.',
    },
  ],
  independentDerivation: 'The separately locked FED-W2-047 source case has $60,000 salary and $10,000 qualified employee tips, so Form 1040 line 11b is $70,000 in this W-2-only slice. The reviewed Schedule 1-A line 2a Puerto Rico exclusion is $81,000; lines 2b–2d are explicit zero. Line 2e is $81,000 and line 3 is $151,000. The single-filer phaseout threshold is $150,000; $1,000 excess is one whole thousand, reducing the $10,000 qualified-tip amount by $100 to a $9,900 Schedule 1-A line 13 candidate. Because the nonzero exclusion is not reconciled through NIIT and the other return worksheets in this W-2 adapter, all Form 1040 tax, refund, and balance outputs remain null.',
  input,
  expected: {
    status: 'needs_review',
    schedule1ATipStatus: 'calculated',
    partIMagiLines: [
      { line: '1', amountCents: 7_000_000 },
      { line: '2a', amountCents: 8_100_000 },
      { line: '2b', amountCents: 0 },
      { line: '2c', amountCents: 0 },
      { line: '2d', amountCents: 0 },
      { line: '2e', amountCents: 8_100_000 },
      { line: '3', amountCents: 15_100_000 },
    ],
    partIILines: [
      { line: '4a', amountCents: 1_000_000 },
      { line: '4b', amountCents: 0 },
      { line: '4c', amountCents: 1_000_000 },
      { line: '5', amountCents: 0 },
      { line: '6', amountCents: 1_000_000 },
      { line: '7', amountCents: 1_000_000 },
      { line: '8', amountCents: 15_100_000 },
      { line: '9', amountCents: 15_000_000 },
      { line: '10', amountCents: 100_000 },
      { line: '11', wholeThousands: 1 },
      { line: '12', amountCents: 10_000 },
      { line: '13', amountCents: 990_000 },
    ],
    returnTaxCents: null,
    refundCents: null,
    balanceDueCents: null,
  },
} as const;

export const PHASE2_2025_SCHEDULE1A_MAGI_ADDBACK_GOLDEN = deepFreeze({
  ...lockBody,
  fixtureFingerprint: 'fnv1a-32:91a4dc6b',
});
