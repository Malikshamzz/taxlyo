import { deepFreeze } from '@/engines/tax/accuracy/integrity';
import type {
  FederalW2AccuracyInput,
  FederalW2Record,
} from '@/engines/tax/accuracy/federal-w2-accuracy';

type SocialSecurityMultiEmployerTaxYear = 2024 | 2025 | 2026;

interface SocialSecurityMultiEmployerGoldenCase {
  readonly id: string;
  readonly taxYear: SocialSecurityMultiEmployerTaxYear;
  readonly sourceAuthorities: readonly {
    readonly id: string;
    readonly sha256: string;
    readonly immutableSnapshotRef: string;
    readonly locator: string;
  }[];
  readonly independentDerivation: string;
  readonly input: FederalW2AccuracyInput;
  readonly expected: {
    readonly socialSecurityWagesCents: number;
    readonly socialSecurityTaxWithheldCents: number;
    readonly employeeSocialSecurityTaxCents: number;
    readonly excessSocialSecurityCreditCents: number;
    readonly employerRefundRequiredForExcessSocialSecurityCents: number;
    readonly medicareWagesCents: number;
    readonly medicareTaxWithheldCents: number;
    readonly employeeMedicareTaxCents: number;
    readonly additionalMedicareTaxCents: number;
    readonly additionalMedicareTaxWithheldCents: number;
    readonly totalPaymentsCents: number;
  };
}

function wageRecord(
  taxYear: SocialSecurityMultiEmployerTaxYear,
  recipient: 'primary' | 'spouse',
  employerNumber: 1 | 2,
): FederalW2Record {
  const wagePerEmployerCents = recipient === 'primary' ? 10_000_000 : 5_000_000;
  const socialSecurityWithheldCents = recipient === 'primary' ? 620_000 : 310_000;
  const medicareWithheldCents = recipient === 'primary' ? 145_000 : 72_500;
  const id = `phase2-ss-${taxYear}-${recipient}-${employerNumber}`;

  return {
    id,
    employerId: `phase2-ss-${taxYear}-${recipient}-employer-${employerNumber}`,
    employmentRelationshipId: `${id}-employment`,
    recipient,
    reportingStatus: 'original',
    box1FederalTaxableWagesCents: wagePerEmployerCents,
    box2FederalIncomeTaxWithheldCents: 0,
    box3SocialSecurityWagesCents: wagePerEmployerCents,
    box4SocialSecurityTaxWithheldCents: socialSecurityWithheldCents,
    box5MedicareWagesCents: wagePerEmployerCents,
    box6MedicareTaxWithheldCents: medicareWithheldCents,
    box7SocialSecurityTipsCents: 0,
    ...(taxYear === 2026 ? { box12CodeTpTipsCents: 0, box14bTippedOccupationCodes: [] } : {}),
    box14RrtaCompensationCents: 0,
    box14AdditionalMedicareTaxWithheldCents: 0,
  };
}

function inputFor(taxYear: SocialSecurityMultiEmployerTaxYear): FederalW2AccuracyInput {
  return {
    taxYear,
    filingStatus: 'married_jointly',
    primaryHasValidEmploymentSsn: true,
    spouseHasValidEmploymentSsn: true,
    w2Records: [
      wageRecord(taxYear, 'primary', 1),
      wageRecord(taxYear, 'primary', 2),
      wageRecord(taxYear, 'spouse', 1),
      wageRecord(taxYear, 'spouse', 2),
    ],
  };
}

function createGoldenCase(
  taxYear: SocialSecurityMultiEmployerTaxYear,
  wageBaseDollars: number,
  maximumEmployeeTaxDollars: number,
  expectedEmployeeTaxCents: number,
  expectedExcessCreditCents: number,
  sourceSha256: string,
  immutableSnapshotRef: string,
  form8959Sha256: string,
  form8959SnapshotRef: string,
  form8959InstructionsSha256: string,
  form8959InstructionsSnapshotRef: string,
  inputFingerprint: string,
  goldenFingerprint: string,
): SocialSecurityMultiEmployerGoldenCase & {
  readonly inputFingerprint: string;
  readonly goldenFingerprint: string;
} {
  const sourceAuthorities = [
    {
      id: `irs.w2-w3-instructions.${taxYear}`,
      sha256: sourceSha256,
      immutableSnapshotRef,
      locator: `Boxes 3, 4, and 7; $${wageBaseDollars.toLocaleString('en-US')} Social Security wage base; $${maximumEmployeeTaxDollars.toLocaleString('en-US', { minimumFractionDigits: 2 })} maximum employee Social Security withholding; excess withholding across multiple employers is claimed on Form 1040`,
    },
    {
      id: taxYear === 2026 ? 'irs.form-8959.2026-draft' : `irs.form-8959.${taxYear}`,
      sha256: form8959Sha256,
      immutableSnapshotRef: form8959SnapshotRef,
      locator: 'Form 8959 Part I lines 1, 4–7: combine W-2 Medicare wages, subtract the filing-status threshold, and apply the 0.9% Additional Medicare Tax rate',
    },
    {
      id: taxYear === 2026 ? 'irs.form-8959-instructions.2026-draft' : `irs.form-8959-instructions.${taxYear}`,
      sha256: form8959InstructionsSha256,
      immutableSnapshotRef: form8959InstructionsSnapshotRef,
      locator: 'Additional Medicare Tax threshold chart; $250,000 married-filing-jointly threshold and $200,000 per-employer withholding trigger',
    },
  ];
  const fixture: SocialSecurityMultiEmployerGoldenCase = {
    id: `PH2-GOLD-SS-MULTI-EMPLOYER-${taxYear}-MFJ-001`,
    taxYear,
    sourceAuthorities,
    independentDerivation: `The primary recipient has two employers paying $100,000 each: $200,000 of covered wages and $12,400 withheld, capped at the annual wage base of $${wageBaseDollars.toLocaleString('en-US')} × 6.2% = $${maximumEmployeeTaxDollars.toLocaleString('en-US', { minimumFractionDigits: 2 })}; only the primary recipient has excess withholding. The spouse has two employers paying $50,000 each: $100,000 of covered wages and $6,200 withheld, all below the individual wage base. The joint return therefore claims only the primary recipient's excess. Total covered wages are $300,000 and Social Security withholding is $18,600. Total Medicare wages are $300,000; the joint $250,000 Additional Medicare threshold leaves $50,000 × 0.9% = $450 tax. Each Form W-2 is below the $200,000 employer withholding trigger, so Additional Medicare withholding is $0; ordinary Medicare withholding/liability is $300,000 × 1.45% = $4,350.`,
    input: inputFor(taxYear),
    expected: {
      socialSecurityWagesCents: 30_000_000,
      socialSecurityTaxWithheldCents: 1_860_000,
      employeeSocialSecurityTaxCents: expectedEmployeeTaxCents,
      excessSocialSecurityCreditCents: expectedExcessCreditCents,
      employerRefundRequiredForExcessSocialSecurityCents: 0,
      medicareWagesCents: 30_000_000,
      medicareTaxWithheldCents: 435_000,
      employeeMedicareTaxCents: 435_000,
      additionalMedicareTaxCents: 45_000,
      additionalMedicareTaxWithheldCents: 0,
      totalPaymentsCents: expectedExcessCreditCents,
    },
  };
  return deepFreeze({
    ...fixture,
    inputFingerprint,
    goldenFingerprint,
  });
}

/**
 * Independent statutory arithmetic, separately locked to each year's retained
 * IRS General Instructions for Forms W-2 and W-3. The 2026 result is
 * intentionally review-only because the full 2026 return remains in progress.
 */
export const PHASE2_SOCIAL_SECURITY_MULTI_EMPLOYER_INDEPENDENT_GOLDENS = deepFreeze([
  createGoldenCase(
    2024,
    168_600,
    10_453.2,
    1_665_320,
    194_680,
    '1eae396d17506e188e6061776730e7610e1a6847fa9683a97b860fa27bc92d79',
    'docs/accuracy-samples/source-snapshots/2024/iw2w3--2024.pdf',
    'b8375fc44add4ea928d7d5b14e840ef66420cda1f6a41e37d58cc13284c8f00d',
    'docs/accuracy-samples/source-snapshots/2024/f8959--2024.pdf',
    '0dae91b288e9f3bc59e21758fd80c96440ee5f3baa133d3ee9dbbebebf81c6f8',
    'docs/accuracy-samples/source-snapshots/2024/i8959--2024.pdf',
    'fnv1a-32:67193994',
    'fnv1a-32:f76bc303',
  ),
  createGoldenCase(
    2025,
    176_100,
    10_918.2,
    1_711_820,
    148_180,
    'bfecbc99720cc8fbedb50f6e698ac1f6fa758dbfa5df775715446b7cc30bae2b',
    'docs/accuracy-samples/source-snapshots/2025/iw2w3--2025.pdf',
    '13e64004948331d2b708c80b1b664bf69675028edd0b84f2de6e3ca9afaa996d',
    'docs/accuracy-samples/source-snapshots/2025/f8959--2025.pdf',
    '1d223be73b4bac959a00e9b55784297bafa73a986567987c083671abf687b68f',
    'docs/accuracy-samples/source-snapshots/2025/i8959--2025.pdf',
    'fnv1a-32:854245c9',
    'fnv1a-32:07ef24cf',
  ),
  createGoldenCase(
    2026,
    184_500,
    11_439,
    1_763_900,
    96_100,
    'd16b9f506f039f5af24f01fad699b0b60d392ac7920fcff528c7d97740c792b6',
    'docs/accuracy-samples/source-snapshots/2026/iw2w3--2026.pdf',
    '8f663b2ca3dd052537a4d8aea4ae9aada0606b0f7dc7711fa8948489ef870d2f',
    'docs/accuracy-samples/source-snapshots/2026/f8959--2026-draft.pdf',
    'c5b1661eeb6cb33be840a0a01616d477d2731d2b3928e1bcd3fa13b1494bbaf1',
    'docs/accuracy-samples/source-snapshots/2026/i8959--2026-draft.pdf',
    'fnv1a-32:8dd2902a',
    'fnv1a-32:3009b990',
  ),
]);
