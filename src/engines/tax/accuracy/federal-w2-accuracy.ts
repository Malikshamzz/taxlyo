import { createDeterministicFingerprint, deepFreeze } from './integrity';
import { createTaxRuleSetFingerprint } from './rule-registry';
import { attachRetainedFederal2025SourceSnapshot } from './federal-source-snapshots-2025';
import { calculateFederalForm1040Line16TaxCents } from './federal-ordinary-income-engine';
import {
  calculateFederalForm4952_2024,
  calculateFederalForm4952_2025,
  type FederalForm4952AuthorityId,
  type FederalForm4952Calculation,
  type FederalForm4952Input2024,
  type FederalForm4952Input2025,
} from './federal-form-4952';
import type { W2CompensationKind } from './federal-w2-compensation';
export type { W2CompensationKind } from './federal-w2-compensation';
import {
  calculatePhase2Schedule1ACombinedTipCandidate,
  type Phase2Schedule1ACombinedTipCandidateInput,
  type Phase2Schedule1ACombinedTipCandidateTrace,
} from './phase2-schedule1a-combined-tip-candidate';
import {
  calculateFederalForm4137,
  type FederalForm4137Calculation,
  type FederalForm4137RecipientCalculation,
  type FederalForm4137RecipientInput,
} from './federal-form-4137';
import {
  calculateFederalForm8919,
  type FederalForm8919Calculation,
  type FederalForm8919RecipientWageBaseInput,
  type FederalForm8919SupportedTaxYear,
  type FederalForm8919WorksheetTrace,
} from './federal-form-8919-accuracy';
import type { FederalForm8919RecipientFacts } from '@/schemas/federal-form-8919.schemas';
import { isRecognized2026TippedOccupationCode } from './treasury-tipped-occupation-codes-2026';
import type {
  TaxAuthorityCitation,
  TaxCalculationSupportAssessment,
  TaxRuleDefinition,
  TaxRulePackageManifest,
  TaxScenario,
  TaxScenarioCalculation,
  TaxScenarioEngine,
  TaxTraceRuleEvaluation,
  TaxTraceValue,
} from './types';

/**
 * Phase 2's federal W-2 engine deliberately works from the amounts reported
 * on an employee's Form W-2.  Box 1, boxes 3+7, box 5, box 2, box 4, and
 * box 6 are separate tax facts; neither a payroll-tax amount nor an amount
 * withheld is inferred from a single generic `w2Income` number.
 *
 * The executable package covers 2024, 2025, and 2026 with distinct annual
 * rate, deduction, credit, payroll-wage-base, and form-authority packages.
 * 2026 remains a planning-year package. Its Form 8919/Form 8959 worksheet
 * preview is provisional and bound to retained IRS draft forms until final
 * instructions can reconcile every supported form path. The package's
 * release status remains `in_review` until the
 * independent tax, engineering, and release approvals required by TAOS are
 * recorded; passing golden scenarios must never be displayed as certification.
 */

export const FEDERAL_W2_ACCURACY_ENGINE_ID = 'federal-w2-compensation-v1';
export const FEDERAL_W2_ACCURACY_ENGINE_VERSION = '2.0.0';
/** Retained for callers that previously imported the first implemented year. */
export const FEDERAL_W2_ACCURACY_TAX_YEAR = 2025 as const;
export const SUPPORTED_FEDERAL_W2_ACCURACY_TAX_YEARS = [2024, 2025, 2026] as const;
export type SupportedFederalW2AccuracyTaxYear = typeof SUPPORTED_FEDERAL_W2_ACCURACY_TAX_YEARS[number];

export type FederalW2FilingStatus =
  | 'single'
  | 'married_jointly'
  | 'married_separately'
  | 'head_of_household'
  | 'qualifying_surviving_spouse';

export type W2Recipient = 'primary' | 'spouse';

export interface W2CompensationLine {
  readonly kind: W2CompensationKind;
  /** Gross value of this line in cents, before the W-2 box treatment below. */
  readonly amountCents: number;
  /** Required for a line that purports to create a Schedule 1-A tip deduction. */
  readonly tippedOccupationIsListed?: boolean;
  /** Qualified overtime is only the FLSA premium above the regular rate. */
  readonly qualifiedOvertimePremiumCents?: number;
  /** A pay statement or equivalent record supports 2025 transition-year reporting. */
  readonly supportingStatementAvailable?: boolean;
}

export interface FederalW2Record {
  readonly id: string;
  readonly employerId: string;
  /** Distinguishes concurrent/serial jobs from a corrected reissue. */
  readonly employmentRelationshipId: string;
  readonly recipient: W2Recipient;
  readonly reportingStatus: 'original' | 'corrected_replacement';
  /** Required only on a corrected replacement; the original is excluded. */
  readonly correctsW2Id?: string;
  /** Form W-2 box 1. */
  readonly box1FederalTaxableWagesCents: number;
  /** Form W-2 box 2.  This is a payment, not final income-tax liability. */
  readonly box2FederalIncomeTaxWithheldCents: number;
  /** Form W-2 box 3, excluding tips separately reported in box 7. */
  readonly box3SocialSecurityWagesCents: number;
  /** Form W-2 box 4. */
  readonly box4SocialSecurityTaxWithheldCents: number;
  /** Form W-2 box 5. */
  readonly box5MedicareWagesCents: number;
  /** Form W-2 box 6, including any Additional Medicare Tax withholding. */
  readonly box6MedicareTaxWithheldCents: number;
  /**
   * Form W-2 box 7. Box 8 is a separate fact and is reconciled through Form
   * 4137 for the authenticated 2024–2026 paths; 2026 uses an IRS draft and
   * remains provisional.
   */
  readonly box7SocialSecurityTipsCents: number;
  /** Form W-2 box 8, allocated tips. The persisted path requires an explicit amount. */
  readonly box8AllocatedTipsCents?: number | null;
  /** 2026 Form W-2 box 12 code TP; NULL/undefined is unresolved. */
  readonly box12CodeTpTipsCents?: number | null;
  /** 2026 Form W-2 box 14b codes; source transcription only, not eligibility adjudication. */
  readonly box14bTippedOccupationCodes?: readonly string[] | null;
  /** Form W-2 box 14 RRTA compensation and tips. NULL/undefined is unresolved. */
  readonly box14RrtaCompensationCents?: number | null;
  /** Form W-2 box 14 Additional Medicare Tax withheld on RRTA compensation. */
  readonly box14AdditionalMedicareTaxWithheldCents?: number | null;
  /**
   * Optional compensation ledger.  When supplied it must reconcile to the
   * W-2 boxes; that gives a caller an auditable classification trace for
   * bonuses, commissions, fringe benefits, benefits, tips, and overtime.
   */
  readonly compensationLines?: readonly W2CompensationLine[];
  /**
   * The supplemental withholding method is retained for traceability only.
   * It never changes final liability; Form W-2 box 2 remains the payment.
   */
  readonly supplementalWithholdingMethod?: 'aggregate' | 'flat_rate' | 'other';
}

export interface FederalW2ScheduleCBusiness {
  readonly id: string;
  readonly recipient: W2Recipient;
  /** Reconciled Schedule C net profit before Schedule SE. Losses require a dedicated adapter. */
  readonly netProfitCents: number;
  /**
   * Reconciled Form 8995 QBI for this business.  It is intentionally an input
   * because deductible half SE tax, business health insurance, retirement,
   * suspended loss, and allocation facts change QBI.
   */
  readonly qualifiedBusinessIncomeCents: number;
  readonly usesAgriculturalOrHorticulturalCooperative?: boolean;
}

export interface FederalW2ItemizedDeductionInput {
  /** Schedule A line 5d before the SALT limitation. */
  readonly stateAndLocalTaxPaidCents: number;
  /** This narrow adapter accepts no other itemized category until its worksheet is wired. */
  readonly otherItemizedDeductionsCents?: number;
  readonly hasForeignIncomeExclusion?: boolean;
}

export interface FederalW2CreditFacts {
  /** The caller has resolved dependency, SSN, residence, and relationship tests. */
  readonly ctcEligibilityVerified?: boolean;
  readonly qualifyingChildrenForCtc?: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  /**
   * Full EITC eligibility is deliberately a resolved fact in this W-2
   * adapter.  The engine supports only the IRS maximum-credit plateau; other
   * income ranges need the published EIC table adapter rather than a linear
   * approximation.
   */
  readonly eitcEligibilityVerified?: boolean;
  readonly qualifyingChildrenForEitc?: 0 | 1 | 2 | 3;
  readonly earnedIncomeForEitcCents?: number;
  /** Explicitly confirms the EITC earned-income worksheet includes Form 8919 line 6. */
  readonly earnedIncomeForEitcIncludesForm8919Wages?: boolean;
  readonly investmentIncomeForEitcCents?: number;
}

export interface FederalW2AccuracyInput {
  readonly taxYear: number;
  readonly filingStatus: FederalW2FilingStatus;
  readonly w2Records: readonly FederalW2Record[];
  /** Detailed month-level Form 4137 facts for retained 2024–2026 worksheet paths. */
  readonly form4137Facts?: readonly FederalForm4137RecipientInput[];
  /** 2024–2026 Form 8919 filed/not-filed claims for each recipient on this return. */
  readonly form8919Facts?: readonly FederalForm8919RecipientFacts[];
  readonly primaryHasValidEmploymentSsn: boolean;
  readonly spouseHasValidEmploymentSsn?: boolean;
  /** Required for an MFS standard deduction; prevents assuming a spouse's choice. */
  readonly mfsSpouseItemizes?: boolean;
  /** For standard-deduction and Schedule 1-A senior treatment. */
  readonly primaryAge65OrOlder?: boolean;
  readonly spouseAge65OrOlder?: boolean;
  readonly primaryIsBlind?: boolean;
  readonly spouseIsBlind?: boolean;
  readonly scheduleCBusinesses?: readonly FederalW2ScheduleCBusiness[];
  /** Ordinary non-W-2 income already reconciled to its reporting form. */
  readonly otherOrdinaryIncomeCents?: number;
  readonly shortTermCapitalGainCents?: number;
  /** Net long-term capital gain amount included on Form 1040 line 7a. */
  readonly longTermCapitalGainCents?: number;
  /** Form 1040 line 3a qualified dividends. */
  readonly qualifiedDividendCents?: number;
  /** Reported 2024/2025 Form 4952 subtotals; used only for review-only worksheet replay. */
  readonly form4952Facts?: FederalForm4952Input2024 | FederalForm4952Input2025;
  /** Exact line inputs needed to select and complete the Form 1040 line 16 worksheet. */
  readonly preferentialIncomeWorksheetFacts?: FederalW2PreferentialIncomeWorksheetFacts;
  /** Reconciled Form 8960 NII; enables a no-approximation NIIT calculation. */
  readonly netInvestmentIncomeCents?: number;
  readonly itemizedDeductions?: FederalW2ItemizedDeductionInput;
  readonly creditFacts?: FederalW2CreditFacts;
  /** Federal income-tax payments other than W-2/8959/SS-credit sources are intentionally excluded. */
  readonly estimatedTaxPaymentsCents?: number;
  /**
   * Schedule 1-A Part I lines 2a–2d for 2025. All four amounts, including
   * explicit zeros, are required when a 2025 Schedule 1-A deduction applies.
   */
  readonly schedule1AMagiAddbacks?: FederalW2Schedule1AMagiAddbacks;
  /** True only when a server-side, source-complete review establishes that Schedule 1-A line 5 business tips are zero. */
  readonly schedule1ABusinessTipFactsReviewedZero?: boolean;
  /** Current, source-reviewed Schedule 1-A line 5 evidence supplied by a server-side adapter; never a client request field. */
  readonly schedule1ABusinessTipCandidateEvidence?: Omit<
    Phase2Schedule1ACombinedTipCandidateInput,
    'taxYear' | 'filingStatus' | 'employeeQualifiedTipsCents'
  >;
}

export interface FederalW2Schedule1AMagiAddbacks {
  readonly puertoRicoExcludedIncomeCents: number;
  readonly form2555Line45Cents: number;
  readonly form2555Line50Cents: number;
  readonly form4563Line15Cents: number;
}

export type FederalW2PreferentialIncomeWorksheetFacts =
  | {
      readonly scheduleDFiled: true;
      /** Explicitly records that no Form 2555/8615/Schedule J tax path is in play. */
      readonly line16TaxMethod: 'regular' | 'form2555' | 'form8615' | 'schedule-j' | 'other';
      /** Form 4952 changes the Schedule D worksheet inputs and requires its 2025 line facts. */
      readonly form4952Filed: boolean;
      readonly scheduleDLine15Cents: number;
      readonly scheduleDLine16Cents: number;
      readonly scheduleDLine18Cents: number;
      readonly scheduleDLine19Cents: number;
    }
  | {
      readonly scheduleDFiled: false;
      readonly line16TaxMethod: 'regular' | 'form2555' | 'form8615' | 'schedule-j' | 'other';
      readonly form4952Filed: boolean;
      /** Form 1040 line 7a capital gain distributions when Schedule D is not filed. */
      readonly form1040Line7aCents: number;
    };

export interface FederalW2AccuracyOutputs {
  readonly federalTaxableWagesCents: number;
  readonly socialSecurityWagesCents: number;
  readonly medicareWagesCents: number;
  readonly additionalMedicareWagesCents: number;
  readonly federalIncomeTaxWithheldCents: number;
  readonly socialSecurityTaxWithheldCents: number;
  readonly medicareTaxWithheldCents: number;
  readonly additionalMedicareTaxWithheldCents: number;
  readonly rrtaCompensationCents: number;
  readonly rrtaAdditionalMedicareTaxCents: number;
  readonly rrtaAdditionalMedicareTaxWithheldCents: number;
  readonly employeeSocialSecurityTaxCents: number;
  readonly employeeMedicareTaxCents: number;
  readonly excessSocialSecurityCreditCents: number;
  readonly employerRefundRequiredForExcessSocialSecurityCents: number;
  readonly qualifiedTipIncomeCents: number;
  readonly form4137UnreportedTipIncomeCents: number;
  readonly form4137MedicareTipsCents: number;
  readonly form4137PayrollTaxCents: number;
  readonly form8919WagesCents: number;
  readonly form8919SocialSecurityTaxCents: number;
  readonly form8919MedicareTaxCents: number;
  readonly form8919PayrollTaxCents: number;
  readonly qualifiedTipDeductionCents: number;
  readonly grossOvertimeCompensationCents: number;
  readonly qualifiedOvertimeCompensationCents: number;
  readonly qualifiedOvertimeDeductionCents: number;
  readonly scheduleCNetProfitCents: number;
  readonly selfEmploymentNetEarningsCents: number;
  readonly selfEmploymentTaxCents: number;
  readonly halfSelfEmploymentTaxDeductionCents: number;
  readonly qbiDeductionCents: number;
  readonly saltDeductionCents: number;
  readonly standardOrItemizedDeductionCents: number;
  readonly enhancedSeniorDeductionCents: number;
  readonly adjustedGrossIncomeCents: number;
  readonly schedule1ADeductionsCents: number;
  readonly taxableIncomeBeforeQbiCents: number;
  readonly taxableIncomeCents: number;
  readonly regularIncomeTaxBeforeCreditsCents: number | null;
  readonly childTaxCreditCents: number | null;
  readonly earnedIncomeCreditCents: number;
  readonly federalIncomeTaxAfterCreditsCents: number | null;
  readonly additionalMedicareTaxCents: number;
  readonly netInvestmentIncomeTaxCents: number;
  /** Form 1040/Schedule 2 liability, excluding normal FICA already withheld by payroll. */
  readonly returnTaxCents: number | null;
  /** Employee FICA cost is shown separately and never treated as a Form 1040 payment. */
  readonly employeePayrollTaxCents: number;
  readonly totalPaymentsCents: number;
  readonly balanceDueCents: number | null;
  readonly refundCents: number | null;
}

export interface FederalW2AccuracyCalculation {
  readonly status: 'supported' | 'needs_review' | 'unsupported';
  readonly outputs: FederalW2AccuracyOutputs;
  readonly blockers: readonly string[];
  readonly warnings: readonly string[];
  readonly worksheets: readonly FederalW2WorksheetTrace[];
  readonly trace?: TaxScenarioCalculation['trace'];
}

export type FederalW2WorksheetLineTrace =
  | {
      readonly line: '11' | '19';
      /** Schedule 1-A lines 11 and 19 are whole numbers of thousands, not dollars. */
      readonly wholeThousands: number;
    }
  | {
      readonly line: '1' | '2a' | '2b' | '2c' | '2d' | '2e' | '3'
        | '4a' | '4b' | '4c' | '4d' | '4e' | '5' | '6' | '7' | '8' | '9' | '10' | '12' | '13' | '14' | '14a' | '14b' | '14c' | '15' | '16' | '17' | '18' | '20' | '21';
      /** Engine precision is integer cents; the form's general rounding rules remain external. */
      readonly amountCents: number;
      readonly note?: string;
    };

export interface FederalW2Schedule1AWorksheetTrace {
  readonly form: 'Schedule 1-A (Form 1040)';
  readonly part: 'II' | 'III';
  readonly taxYear: 2025;
  /** This is only the W-2 qualified-overtime slice, not the full return worksheet. */
  readonly scope: 'w2-and-form4137-qualified-tips-slice' | 'w2-qualified-overtime-slice';
  readonly status: 'calculated' | 'ineligible' | 'not_applicable' | 'needs_review';
  readonly authorityIds: readonly (
    | 'irs.schedule-1-a.additional-deductions.2025'
    | 'irs.notice.2025-69'
    | 'irs.form-4137.2025'
    | 'irs.form-1040-instructions.2025'
    | 'irs.treasury-reg.1.224-1.final.2026'
  )[];
  readonly lines: readonly FederalW2WorksheetLineTrace[];
  /** Part I inputs and derived MAGI lines used by the deduction phaseout. */
  readonly partIMagiLines?: readonly FederalW2WorksheetLineTrace[];
  /**
   * The 2025 Schedule 1-A employer worksheet is required when qualified tips
   * span multiple employers. Values are the qualified portions tied to each
   * internal employer key; the key is not an EIN and does not replace source
   * document reconciliation.
   */
  readonly employerRows?: readonly FederalW2Schedule1AEmployerRowTrace[];
  readonly limitations: readonly string[];
  readonly reason?: string;
}

export interface FederalW2Schedule1AEmployerRowTrace {
  readonly recipient: W2Recipient;
  readonly employerId: string;
  readonly w2QualifiedTipsCents: number;
  /** Qualified tips included in this employer's Form 4137 line 1(c), when that Form 4137 row is filed. */
  readonly form4137Line1ColumnCQualifiedTipsCents: number;
  /** The IRS worksheet uses the larger of the W-2 and Form 4137 qualified amounts. */
  readonly worksheetQualifiedTipsCents: number;
}

export interface FederalW2Schedule1A2026DraftInputReviewTrace {
  readonly form: 'Schedule 1-A (Form 1040)';
  readonly part: 'II';
  readonly taxYear: 2026;
  readonly scope: 'source-reported-tip-input-review-only';
  readonly status: 'needs_review';
  readonly authorityIds: readonly (
    | 'irs.schedule-1-a.additional-deductions.2026-draft'
    | 'irs.form-1040.2026-draft'
    | 'irs.w2-w3-instructions.2026'
    | 'irs.form-4137.2026-draft'
    | 'irs.treasury-reg.1.224-1.final.2026'
    | 'irs.tipped-occupations.list.2026'
  )[];
  readonly lines: readonly [];
  readonly sourceRows: readonly {
    readonly recipient: W2Recipient;
    /** Internal employer key only; not an EIN reconciliation. */
    readonly employerId: string;
    readonly w2Box12CodeTpReportedTipsCents: number | null;
    /** NULL means unresolved; [] is a source-confirmed blank. */
    readonly box14bOccupationCodes: readonly string[] | null;
    /** NULL means no validated Form 4137 line 1(c) trace is available yet. */
    readonly form4137Line1ColumnCReportedTipsCents: number | null;
    /** Taxpayer-entered Form 4137 classification, not an eligibility decision. */
    readonly taxpayerReportedQualifiedUnreportedTipsCents: number | null;
  }[];
  /** No Schedule 1-A line amount is calculated from unadjudicated source facts. */
  readonly candidateLines: readonly [];
  readonly blockers: readonly string[];
  readonly limitations: readonly string[];
}

export interface FederalW2Schedule1A2026DraftReviewedEmployerInput {
  readonly recipient: W2Recipient;
  readonly employerId: string;
  /** Exact name from Form W-2 box c, source-reviewed for the linked row. */
  readonly employerName: string;
  /** Canonical nine-digit EIN from Form W-2 box b, source-reviewed for the linked row. */
  readonly employerEin: string;
  readonly w2Box12CodeTpReportedTipsCents: number;
  readonly qualifiedTipsIncludedInW2Box12CodeTpCents: number;
  readonly form4137Line1ColumnCReportedTipsCents: number;
  readonly qualifiedTipsIncludedInForm4137Line1ColumnCCents: number;
  /** IDs returned only after the service has revalidated source and eligibility reviews. */
  readonly sourceReviewId: string;
  readonly eligibilityReviewId: string;
}

export interface FederalW2Schedule1A2026DraftTipCandidateTrace {
  readonly form: 'Schedule 1-A (Form 1040)';
  readonly part: 'II';
  readonly taxYear: 2026;
  readonly scope: 'independently-reviewed-employer-rows-candidate-only';
  /** Draft-form arithmetic never grants filing or tax-calculation permission. */
  readonly status: 'needs_review';
  readonly authorityIds: readonly (
    | 'irs.schedule-1-a.additional-deductions.2026-draft'
    | 'irs.form-1040.2026-draft'
    | 'irs.w2-w3-instructions.2026'
    | 'irs.form-4137.2026-draft'
    | 'irs.treasury-reg.1.224-1.final.2026'
    | 'irs.tipped-occupations.list.2026'
  )[];
  readonly employerRows: readonly {
    readonly recipient: W2Recipient;
    readonly employerId: string;
    readonly employerName: string;
    readonly employerEin: string;
    readonly qualifiedW2TipsCents: number;
    readonly qualifiedForm4137Line1ColumnCTipsCents: number;
    readonly worksheetCandidateCents: number;
  }[];
  /** Candidate lines are isolated from filed calculation outputs by name and status. */
  readonly candidateLines: readonly FederalW2Schedule1A2026DraftCandidateLineTrace[];
  readonly blockers: readonly string[];
  readonly limitations: readonly string[];
}

export type FederalW2Schedule1A2026DraftCandidateLineTrace =
  | { readonly line: '13'; readonly wholeThousands: number }
  | {
      readonly line: '1' | '2a' | '2b' | '2c' | '2d' | '2e' | '3'
        | '4a' | '4b' | '4c' | '4d' | '4e' | '5' | '7' | '8' | '9' | '10' | '11' | '12' | '14' | '15';
      readonly amountCents: number;
      readonly note?: string;
    };

export interface FederalW2Schedule1A2026DraftTipCandidateInput {
  readonly filingStatus: FederalW2FilingStatus;
  /** The source-reviewed Schedule 1-A Part I components; line 3 is calculated from these facts. */
  readonly schedule1AMagiPartI: {
    readonly form1040Line11bCents: number;
    readonly puertoRicoExcludedIncomeCents: number;
    readonly form2555Line45Cents: number;
    readonly form2555Line50Cents: number;
    readonly form4563Line15Cents: number;
    /** Binds the current source reviews for all five components, including explicit zeros. */
    readonly reviewId: string;
  };
  /** Explicitly source-reviewed zero; business-reported tip worksheet is outside this candidate. */
  readonly qualifiedBusinessTipsCents: number;
  readonly businessTipReviewId: string;
  readonly employerRows: readonly FederalW2Schedule1A2026DraftReviewedEmployerInput[];
}

export interface FederalW2Form8959WorksheetLineTrace {
  readonly line: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20' | '21' | '22' | '23' | '24';
  /** Engine precision is integer cents; form-level dollar rounding remains external. */
  readonly amountCents: number;
  readonly note?: string;
}

export interface FederalW2Form8959WorksheetTrace {
  readonly form: 'Form 8959';
  readonly taxYear: 2024 | 2025 | 2026;
  /** W-2 wages and modeled Schedule SE income only; unsupported sources remain outside scope. */
  readonly scope: 'w2-form4137-form8919-and-modeled-schedule-se-slice';
  readonly status: 'calculated' | 'needs_review';
  readonly authorityIds: readonly (
    | 'irs.form-8959.2024'
    | 'irs.form-8959-instructions.2024'
    | 'irs.form-8959.2025'
    | 'irs.form-8959-instructions.2025'
    | 'irs.form-8959.2026-draft'
    | 'irs.form-8959-instructions.2026-draft'
  )[];
  readonly lines: readonly FederalW2Form8959WorksheetLineTrace[];
  readonly limitations: readonly string[];
}

export interface FederalW2QualifiedDividendsCapitalGainWorksheetTrace {
  readonly form: 'Qualified Dividends and Capital Gain Tax Worksheet (Form 1040 line 16)';
  readonly taxYear: 2024 | 2025;
  readonly scope: 'explicit-form-1040-and-schedule-d-line-facts';
  readonly status: 'calculated';
  readonly authorityIds: readonly (
    | 'irs.form-1040-instructions.2024'
    | 'irs.form-1040-instructions.2025'
    | 'irs.schedule-d-instructions.2024'
    | 'irs.schedule-d-instructions.2025'
  )[];
  readonly lines: readonly {
    readonly line: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20' | '21' | '22' | '23' | '24' | '25';
    readonly amountCents: number;
  }[];
  readonly limitations: readonly string[];
}

export interface FederalW2ScheduleDTaxWorksheetTrace {
  readonly form: 'Schedule D Tax Worksheet (Form 1040 line 16)';
  readonly taxYear: 2024 | 2025;
  readonly scope: 'reported-form-1040-and-schedule-d-lines-without-form-4952' | 'reported-form-lines-with-form-4952';
  readonly status: 'calculated';
  readonly authorityIds: readonly (
    | 'irs.schedule-d-instructions.2024'
    | 'irs.schedule-d-instructions.2025'
    | 'irs.form-1040-instructions.2024'
    | 'irs.form-1040-instructions.2025'
    | FederalForm4952AuthorityId
  )[];
  readonly lines: readonly {
    readonly line: '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13' | '14' | '15' | '16' | '17' | '18' | '19' | '20' | '21' | '22' | '23' | '24' | '25' | '26' | '27' | '28' | '29' | '30' | '31' | '32' | '33' | '34' | '35' | '36' | '37' | '38' | '39' | '40' | '41' | '42' | '43' | '44' | '45' | '46' | '47';
    readonly amountCents: number;
  }[];
  readonly skippedLines: readonly {
    readonly line: '23-43' | '35-40' | '41-43';
    readonly reason: string;
  }[];
  readonly limitations: readonly string[];
}

export interface FederalW2Form4137WorksheetTrace {
  readonly form: 'Form 4137';
  readonly recipient: W2Recipient;
  readonly dataSource: FederalForm4137RecipientInput['dataSource'];
  readonly taxYear: 2024 | 2025 | 2026;
  readonly status: 'calculated' | 'needs_review';
  readonly authorityIds: readonly (
    | 'irs.form-4137.2024'
    | 'irs.form-1040-instructions.2024'
    | 'irs.form-4137.2025'
    | 'irs.form-1040-instructions.2025'
    | 'irs.form-4137.2026-draft'
    | 'irs.form-1040.2026-draft'
    | 'irs.schedule-1-a.additional-deductions.2026-draft'
  )[];
  readonly employers: FederalForm4137RecipientCalculation['employers'];
  readonly lines: readonly {
    readonly line: '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | '11' | '12' | '13';
    readonly amountCents: number;
  }[];
  readonly limitations: readonly string[];
}

export interface FederalW2Form8919WorksheetTrace extends FederalForm8919WorksheetTrace {
  readonly authorityIds: readonly (
    | 'irs.form-8919.2024'
    | 'irs.form-8919.2025'
    | 'irs.form-8959.2024'
    | 'irs.form-8959.2025'
    | 'irs.form-1040-instructions.2024'
    | 'irs.form-1040-instructions.2025'
    | 'irs.schedule-se-form.2024'
    | 'irs.schedule-se-form.2025'
    | 'irs.form-8919.2026-draft'
    | 'irs.form-8959.2026-draft'
    | 'irs.form-1040.2026-draft'
    | 'irs.schedule-1-a.additional-deductions.2026-draft'
    | 'irs.schedule-se-form.2026-draft'
  )[];
}

export type FederalW2WorksheetTrace =
  | Phase2Schedule1ACombinedTipCandidateTrace
  | FederalW2Schedule1AWorksheetTrace
  | FederalW2Schedule1A2026DraftInputReviewTrace
  | FederalW2Form8959WorksheetTrace
  | FederalW2Form4137WorksheetTrace
  | FederalW2Form8919WorksheetTrace
  | FederalForm4952Calculation
  | FederalW2QualifiedDividendsCapitalGainWorksheetTrace
  | FederalW2ScheduleDTaxWorksheetTrace;

interface Schedule1APhaseoutCalculation {
  readonly status: 'calculated' | 'ineligible' | 'not_applicable' | 'needs_review';
  readonly candidateCents: number;
  readonly cappedCandidateCents: number;
  readonly modifiedAdjustedGrossIncomeCents: number;
  readonly partIMagiLines: readonly FederalW2WorksheetLineTrace[];
  readonly thresholdCents: number;
  readonly excessCents: number;
  readonly phaseoutThousands: number;
  readonly reductionCents: number;
  readonly deductionCents: number;
}

const FEDERAL_JURISDICTION = { country: 'US' } as const;
const EMPTY_OUTPUTS: FederalW2AccuracyOutputs = deepFreeze({
  federalTaxableWagesCents: 0,
  socialSecurityWagesCents: 0,
  medicareWagesCents: 0,
  additionalMedicareWagesCents: 0,
  federalIncomeTaxWithheldCents: 0,
  socialSecurityTaxWithheldCents: 0,
  medicareTaxWithheldCents: 0,
  additionalMedicareTaxWithheldCents: 0,
  rrtaCompensationCents: 0,
  rrtaAdditionalMedicareTaxCents: 0,
  rrtaAdditionalMedicareTaxWithheldCents: 0,
  employeeSocialSecurityTaxCents: 0,
  employeeMedicareTaxCents: 0,
  excessSocialSecurityCreditCents: 0,
  employerRefundRequiredForExcessSocialSecurityCents: 0,
  qualifiedTipIncomeCents: 0,
  form4137UnreportedTipIncomeCents: 0,
  form4137MedicareTipsCents: 0,
  form4137PayrollTaxCents: 0,
  form8919WagesCents: 0,
  form8919SocialSecurityTaxCents: 0,
  form8919MedicareTaxCents: 0,
  form8919PayrollTaxCents: 0,
  qualifiedTipDeductionCents: 0,
  grossOvertimeCompensationCents: 0,
  qualifiedOvertimeCompensationCents: 0,
  qualifiedOvertimeDeductionCents: 0,
  scheduleCNetProfitCents: 0,
  selfEmploymentNetEarningsCents: 0,
  selfEmploymentTaxCents: 0,
  halfSelfEmploymentTaxDeductionCents: 0,
  qbiDeductionCents: 0,
  saltDeductionCents: 0,
  standardOrItemizedDeductionCents: 0,
  enhancedSeniorDeductionCents: 0,
  adjustedGrossIncomeCents: 0,
  schedule1ADeductionsCents: 0,
  taxableIncomeBeforeQbiCents: 0,
  taxableIncomeCents: 0,
  regularIncomeTaxBeforeCreditsCents: null,
  childTaxCreditCents: null,
  earnedIncomeCreditCents: 0,
  federalIncomeTaxAfterCreditsCents: null,
  additionalMedicareTaxCents: 0,
  netInvestmentIncomeTaxCents: 0,
  returnTaxCents: null,
  employeePayrollTaxCents: 0,
  totalPaymentsCents: 0,
  balanceDueCents: null,
  refundCents: null,
});

export const FEDERAL_W2_2025_AUTHORITIES: readonly TaxAuthorityCitation[] = deepFreeze(([
  {
    id: 'irs.w2-w3-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: '2025 General Instructions for Forms W-2 and W-3',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/iw2w3--2025.pdf',
    locator: 'Boxes 1 through 8; box 10; box 12 codes C, D, and W; corrected Forms W-2c',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-08-09',
    contentSha256: 'bfecbc99720cc8fbedb50f6e698ac1f6fa758dbfa5df775715446b7cc30bae2b',
  },
  {
    id: 'irs.schedule-1-a.additional-deductions.2025',
    authorityType: 'irs_form_instruction',
    title: 'Schedule 1-A (Form 1040), Additional Deductions, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f1040s1a--2025.pdf',
    locator: 'Part II lines 4a-13: qualified employee tips, Form 4137 line 1(c), qualified-tips-from-more-than-one-employer worksheet carry to line 4c, $25,000 cap and MAGI phaseout; Part III lines 14a-21: qualified overtime compensation and phaseout',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-11-04',
    retrievedAt: '2026-08-09',
    contentSha256: '64f97b38ff4218e2f188fd55a8aab7043556687487c82bbefe0b6dd1a956ecd4',
  },
  {
    id: 'irs.treasury-reg.1.224-1.final.2026',
    authorityType: 'treasury_regulation',
    title: 'TD 10044, Occupations that Customarily and Regularly Received Tips; Definition of Qualified Tips',
    canonicalUrl: 'https://www.irs.gov/irb/2026-18_IRB',
    locator: '26 C.F.R. § 1.224-1(a)-(j): definition and reporting of qualified tips, $25,000 cap and $100 per $1,000 MAGI reduction, occupation list, SSN/MFJ rules, applicability to tax years beginning after December 31, 2024; paragraph (g) is reserved and does not finalize SSTB guidance',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2026-04-13',
    retrievedAt: '2026-10-24',
    contentSha256: '7a424e393915da2218968067bcd0a1c1ab758e13102c07796e2ca37a4b1f6cb0',
    sourceEvidenceStatus: 'verified_snapshot',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/irb26-18.pdf',
  },
  {
    id: 'irs.notice.2025-69',
    authorityType: 'irs_notice',
    title: 'Notice 2025-69, Guidance for Individual Taxpayers who received Qualified Tips or Qualified Overtime Compensation in 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-drop/n-25-69.pdf',
    locator: 'Parts I through V; 2025 transition reporting, qualified-tip and qualified-overtime definitions',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-08',
    retrievedAt: '2026-08-09',
    contentSha256: 'e405c12d18c8a23524fbc822b61ec32e7885ace7caf01c433d6dbd9a42c8caef',
  },
  {
    id: 'irs.form-4137.2025',
    authorityType: 'irs_form_instruction',
    title: 'Form 4137, Social Security and Medicare Tax on Unreported Tip Income, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f4137--2025.pdf',
    locator: 'Lines 1–13 and instructions: employer/month tip reporting, allocated tips, under-$20 monthly exclusion, Social Security wage-base coordination, payroll tax, Form 1040 line 1c, and Schedule 2 line 5',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-03-27',
    retrievedAt: '2026-10-14',
    contentSha256: 'f2f7a8220e10c98e1aa0fee4bdb83a8ece8c2c97449208b2a8f9be0189bcb438',
    sourceEvidenceStatus: 'verified_snapshot',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f4137--2025.pdf',
  },
  {
    id: 'irs.form-8919.2025',
    authorityType: 'irs_form_instruction',
    title: 'Form 8919, Uncollected Social Security and Medicare Tax on Wages, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8919--2025.pdf',
    locator: 'Reason codes A, C, G, and H; lines 1–13; wage-base coordination; Form 1040 line 1g; Schedule 2 line 6',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-11-19',
    retrievedAt: '2026-10-08',
    contentSha256: '84102b12172602529533516ffe3b557794fb1b7453e97f9427a4d3e557f4003e',
    sourceEvidenceStatus: 'verified_snapshot',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f8919--2025.pdf',
  },
  {
    id: 'irs.schedule-se-form.2025',
    authorityType: 'irs_form_instruction',
    title: 'Schedule SE (Form 1040), Self-Employment Tax, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f1040sse--2025.pdf',
    locator: 'Part I lines 7–13; line 8a W-2 Social Security wages and railroad Tier 1 compensation, line 8b Form 4137 line 10, line 8c Form 8919 line 10, and line 8d shared wage-base total',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-05-07',
    retrievedAt: '2026-10-08',
    contentSha256: '05bc2b3e1dfca65d8c6fc6d652af4fa3736e953c6575d6e9f82590484677d347',
    sourceEvidenceStatus: 'verified_snapshot',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1040sse--2025.pdf',
  },
  {
    id: 'irs.schedule-se-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: 'Instructions for Schedule SE (Form 1040), tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sse--2025.pdf',
    locator: 'Part I lines 1a–13, including Form W-2, Form 4137, Form 8919, railroad Tier 1 compensation, and the shared Social Security wage base',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-11-06',
    retrievedAt: '2026-10-08',
    contentSha256: 'ea9e3120706f9d5e21ce1c6cbec256b5e2e2bf02c44759773d9236462cf4d800',
    sourceEvidenceStatus: 'verified_snapshot',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040sse--2025.pdf',
  },
  {
    id: 'irs.form-8959.2025',
    authorityType: 'irs_form_instruction',
    title: 'Form 8959, Additional Medicare Tax, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8959--2025.pdf',
    locator: 'Parts I, II, IV, and V; lines 1 through 24, including the Part V box 5 wage withholding reconciliation on lines 20-22',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-04-30',
    retrievedAt: '2026-08-09',
    contentSha256: '13e64004948331d2b708c80b1b664bf69675028edd0b84f2de6e3ca9afaa996d',
    sourceEvidenceStatus: 'verified_snapshot',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f8959--2025.pdf',
  },
  {
    id: 'irs.form-8959-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: 'Instructions for Form 8959, Additional Medicare Tax, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8959--2025.pdf',
    locator: 'Threshold Amounts for Additional Medicare Tax; qualifying surviving spouse',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-10-06',
    contentSha256: '1d223be73b4bac959a00e9b55784297bafa73a986567987c083671abf687b68f',
    sourceEvidenceStatus: 'verified_snapshot',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i8959--2025.pdf',
  },
  {
    id: 'irs.form-1040-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: 'Instructions for Form 1040, tax computation and QSS standard deduction, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040gi--2025.pdf',
    locator: 'Qualified Tips From More Than One Employer Worksheet, columns (b)-(d) and line 2 carry to Schedule 1-A line 4c; lines 4a-4c instructions; Line 16 Tax Table below $100,000 and Tax Computation Worksheet at $100,000 or more; Qualified Dividends and Capital Gain Tax Worksheet; QSS tax-table column; standard deduction',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-10-06',
    contentSha256: '482e9c487c608f1bbeaceef35bc3c0933e8b35443cfff447e4279d590468364a',
    sourceEvidenceStatus: 'verified_snapshot',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040gi--2025.pdf',
  },
  {
    id: 'irs.schedule-d-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: 'Instructions for Schedule D (Form 1040), tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sd--2025.pdf',
    locator: 'Schedule D Tax Worksheet, lines 1 through 47; Qualified Dividends and Capital Gain Tax Worksheet instructions and Schedule D lines 15, 16, 18, and 19',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-10-23',
    contentSha256: '650643a686378b7573e4f4476ee4e7c9f9bab1384314dca32dc336f7b2276002',
    sourceEvidenceStatus: 'verified_snapshot',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i1040sd--2025.pdf',
  },
  {
    id: 'irs.form.4952.investment-interest.2025',
    authorityType: 'irs_form_instruction',
    title: 'Form 4952 (2025) — Investment Interest Expense Deduction',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f4952--2025.pdf',
    locator: 'Lines 1–8 and instructions for lines 4e/4g; reported investment-interest limitation and capital-gain tax election inputs to the Schedule D Tax Worksheet',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-05-28',
    retrievedAt: '2026-10-23',
    contentSha256: '5113c1669c7ca4ab49b3e6322c675e14f53d6053b49e59fea27677dbc210df03',
    sourceEvidenceStatus: 'verified_snapshot',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f4952--2025.pdf',
  },
  {
    id: 'irs.rev-proc.2024-40',
    authorityType: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2024-40, 2025 inflation-adjusted tax items',
    canonicalUrl: 'https://www.irs.gov/pub/irs-irbs/irb24-45.pdf',
    locator: 'Section 2.01, .03, .06, and .15',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2024-11-04',
    retrievedAt: '2026-08-09',
    contentSha256: 'fdf2fd0c5cdc2ac067bb3cf2de99c7f637e10e6db7c84f157479b02ceac4f304',
  },
  {
    id: 'irs.rev-proc.2025-32.2025-standard-deduction-amendment',
    authorityType: 'irs_revenue_procedure',
    title: 'Rev. Proc. 2025-32, 2025 adjusted items as modified by the One, Big, Beautiful Bill Act',
    canonicalUrl: 'https://www.irs.gov/pub/irs-irbs/irb25-45.pdf',
    locator: 'Section 3.01, 2025 standard deduction amounts as modified by OBBBA',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-11-03',
    retrievedAt: '2026-08-09',
    contentSha256: '42a181be1a584c05821e725806efa720550b05e35708fbc2b0b6190b10c8270d',
  },
  {
    id: 'irs.schedule-a-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: 'Instructions for Schedule A (Form 1040), tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sca--2025.pdf',
    locator: 'Line 5e and State and Local Tax Deduction Worksheet, lines 1 through 10',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-08-09',
    contentSha256: 'b0999b12d9dc4b13868501a9c1879011c00d2fc035f13a1391251d355a6242c8',
  },
  {
    id: 'irs.form-8995-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: 'Instructions for Form 8995, Qualified Business Income Deduction Simplified Computation, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8995--2025.pdf',
    locator: 'Purpose, taxable-income limitation, and QBI limitation',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-08-09',
    contentSha256: '875843baead68f6fa9aa7c3f6f27d6c1f37cb971ac334bcf414acdb4c1487684',
  },
  {
    id: 'irs.form-8960-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: 'Instructions for Form 8960, Net Investment Income Tax, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8960--2025.pdf',
    locator: 'Line 14 threshold and line 17 NIIT computation',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-08-09',
    contentSha256: 'b10fbb23ff4a053db197285497a00914c558e3ae0cdf5c956b7c0c7867376428',
    sourceEvidenceStatus: 'verified_snapshot',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/i8960--2025.pdf',
  },
  {
    id: 'irs.schedule-8812-instructions.2025',
    authorityType: 'irs_form_instruction',
    title: 'Instructions for Schedule 8812 (Form 1040), Credits for Qualifying Children and Other Dependents, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040s8--2025.pdf',
    locator: 'CTC amount, taxpayer and child SSN requirements, and Part I phaseout',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-08-09',
    contentSha256: 'bb9788cdf068f9d3a666b2fc351b6bd963e1e848f295d0d01df63848628e1794',
  },
  {
    id: 'irs.pub-596.2025',
    authorityType: 'irs_publication',
    title: 'Publication 596, Earned Income Credit, tax year 2025',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p596--2025.pdf',
    locator: 'EITC table and filing-status rules',
    jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-12-01',
    retrievedAt: '2026-10-06',
    contentSha256: '29e8c6695912318253743210fcd68aaa10ad874c76edcab4aa7dc4b23ff51dbf',
    sourceEvidenceStatus: 'verified_snapshot',
    immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/p596--2025.pdf',
  },
] satisfies TaxAuthorityCitation[]).map(attachRetainedFederal2025SourceSnapshot));

function ruleId(suffix: string): string {
  return `federal.2025.w2.${suffix}`;
}

function rule(
  suffix: string,
  authorityIds: readonly string[],
  dependencies: readonly string[],
  formulaId: string,
  version = '2025.1.0',
): TaxRuleDefinition {
  return {
    id: ruleId(suffix),
    taxYear: FEDERAL_W2_ACCURACY_TAX_YEAR,
    jurisdiction: FEDERAL_JURISDICTION,
    effectiveStart: '2025-01-01',
    expirationDate: '2025-12-31',
    version,
    status: 'active',
    authorityIds,
    dependencies,
    implementation: {
      module: '@/engines/tax/accuracy/federal-w2-accuracy',
      formulaId,
      precisionPolicy: 'integer cents; form-specific whole-dollar boundaries are rejected instead of rounded silently',
    },
  };
}

export const FEDERAL_W2_2025_RULES: readonly TaxRuleDefinition[] = deepFreeze([
  rule('corrected-w2-resolution', ['irs.w2-w3-instructions.2025'], [], 'w2c-replacement-resolution-v1'),
  rule('compensation-classification', ['irs.w2-w3-instructions.2025'], ['federal.2025.w2.corrected-w2-resolution'], 'w2-box-classification-v1'),
  rule('social-security-wage-base', ['irs.w2-w3-instructions.2025'], ['federal.2025.w2.compensation-classification'], 'per-recipient-wage-base-v1'),
  rule('social-security-multiple-employer-credit', ['irs.w2-w3-instructions.2025'], ['federal.2025.w2.social-security-wage-base'], 'multi-employer-excess-credit-v1'),
  rule('medicare-wages', ['irs.w2-w3-instructions.2025'], ['federal.2025.w2.compensation-classification'], 'uncapped-medicare-wages-v1'),
  rule('additional-medicare', ['irs.form-8959.2025', 'irs.form-8959-instructions.2025'], ['federal.2025.w2.medicare-wages', 'federal.2025.w2.form-4137-unreported-tip-tax', 'federal.2025.w2.form-8919-uncollected-wage-tax'], 'form-8959-parts-i-iv-w2-form4137-form8919-rrta-v5', '2025.7.0'),
  rule('withholding-reconciliation', ['irs.w2-w3-instructions.2025', 'irs.form-8959.2025', 'irs.form-8959-instructions.2025'], ['federal.2025.w2.additional-medicare'], 'form-8959-lines19-24-w2-box14-rrta-v3', '2025.4.0'),
  rule('form-4137-unreported-tip-tax', ['irs.form-4137.2025', 'irs.form-8959.2025', 'irs.form-1040-instructions.2025'], ['federal.2025.w2.social-security-wage-base'], 'form-4137-lines-1-13-rrta-wage-base-v2', '2025.6.0'),
  rule('form-8919-uncollected-wage-tax', ['irs.form-8919.2025', 'irs.form-8959.2025', 'irs.form-1040-instructions.2025'], ['federal.2025.w2.social-security-wage-base', 'federal.2025.w2.form-4137-unreported-tip-tax'], 'form-8919-lines-1-13-form-1040-form8959-schedule-se-v2', '2025.2.0'),
  rule('qualified-tips-deduction', ['irs.schedule-1-a.additional-deductions.2025', 'irs.notice.2025-69', 'irs.form-4137.2025', 'irs.form-1040-instructions.2025', 'irs.treasury-reg.1.224-1.final.2026'], ['federal.2025.w2.compensation-classification', 'federal.2025.w2.form-4137-unreported-tip-tax', 'federal.2025.w2.form-8919-uncollected-wage-tax'], 'schedule-1a-qualified-tips-v6-complete-part-i-magi', '2025.8.0'),
  rule('qualified-overtime-deduction', ['irs.schedule-1-a.additional-deductions.2025', 'irs.notice.2025-69'], ['federal.2025.w2.compensation-classification', 'federal.2025.w2.form-8919-uncollected-wage-tax'], 'schedule-1a-qualified-overtime-v4-complete-part-i-magi', '2025.4.0'),
  rule('schedule-se-coordination', ['irs.schedule-se-form.2025', 'irs.schedule-se-instructions.2025', 'irs.w2-w3-instructions.2025', 'irs.form-4137.2025', 'irs.form-8919.2025'], ['federal.2025.w2.social-security-wage-base', 'federal.2025.w2.form-4137-unreported-tip-tax', 'federal.2025.w2.form-8919-uncollected-wage-tax'], 'schedule-se-lines8a-8d-w2-rrta-form4137-form8919-shared-wage-base-v2'),
  rule('qbi-simple-computation', ['irs.form-8995-instructions.2025'], ['federal.2025.w2.schedule-se-coordination'], 'form-8995-simple-computation-v1'),
  rule('niit', ['irs.form-8960-instructions.2025'], ['federal.2025.w2.form-8919-uncollected-wage-tax'], 'form-8960-niit-wage-income-magi-v2'),
  rule('salt', ['irs.schedule-a-instructions.2025'], [], 'schedule-a-salt-cap-and-phaseout-v1'),
  rule('standard-deduction-and-rate-table', ['irs.rev-proc.2024-40', 'irs.rev-proc.2025-32.2025-standard-deduction-amendment', 'irs.form-1040-instructions.2025'], [], '2025-rate-table-and-deduction-v1'),
  rule('form-1040-line16-tax-computation', ['irs.form-1040-instructions.2025'], ['federal.2025.w2.standard-deduction-and-rate-table'], 'form1040-source-tax-table-under-100k-worksheet-otherwise-v2', '2025.2.0'),
  rule('form-1040-qualified-dividends-capital-gain-tax-worksheet', ['irs.form-1040-instructions.2025', 'irs.schedule-d-instructions.2025'], ['federal.2025.w2.form-1040-line16-tax-computation'], 'form1040-qualified-dividends-capital-gain-tax-worksheet-v2'),
  rule('form-4952-schedule-d-integration', ['irs.form.4952.investment-interest.2025', 'irs.schedule-d-instructions.2025'], ['federal.2025.w2.form-1040-line16-tax-computation'], 'form-4952-lines-1-through-8-and-schedule-d-lines-3-through-6-v1'),
  rule('schedule-d-tax-worksheet', ['irs.schedule-d-instructions.2025', 'irs.form-1040-instructions.2025', 'irs.form.4952.investment-interest.2025'], ['federal.2025.w2.form-1040-line16-tax-computation', 'federal.2025.w2.form-4952-schedule-d-integration'], 'schedule-d-tax-worksheet-lines-1-through-47-form-4952-v2'),
  rule('child-tax-credit', ['irs.schedule-8812-instructions.2025'], ['federal.2025.w2.form-1040-line16-tax-computation', 'federal.2025.w2.form-8919-uncollected-wage-tax'], 'schedule-8812-nonrefundable-ctc-form8919-agi-v2'),
  rule('eitc-max-band', ['irs.rev-proc.2024-40', 'irs.pub-596.2025'], ['federal.2025.w2.standard-deduction-and-rate-table', 'federal.2025.w2.form-8919-uncollected-wage-tax'], '2025-eitc-max-band-form8919-earned-income-agi-v2'),
]);

export const FEDERAL_W2_2025_RULE_IDS = FEDERAL_W2_2025_RULES.map((entry) => entry.id);

export const FEDERAL_W2_2025_RULE_PACKAGE: TaxRulePackageManifest = deepFreeze({
  id: 'federal-w2-compensation-2025',
  version: '2025.15.0',
  status: 'in_review',
  jurisdiction: FEDERAL_JURISDICTION,
  taxYear: 2025,
  effectiveStart: '2025-01-01',
  effectiveEnd: '2025-12-31',
  ruleIds: [...FEDERAL_W2_2025_RULE_IDS],
  appliesWhen: [
    'U.S. federal 2025 Form W-2 and the applicable Form 4137 and Form 8919 filed/not-filed recipient facts are complete.',
    'Form 4952 support is limited to reported 2025 line inputs and Schedule D Tax Worksheet lines 3–6; investment eligibility and source completeness remain under review.',
    'RRTA is limited to the explicit Form W-2 box 14 compensation and Additional Medicare withholding facts for tax year 2025; employee-representative Form CT-2, territory forms, foreign-exclusion, loss, and other nonstandard form pathways remain unsupported.',
  ],
  produces: [
    'W-2 federal taxable wages, Social Security wages, Medicare wages, and payroll-tax trace.',
    '2025 Form 4137 lines 1–13, Form 8919 lines 1–13, Form 1040 lines 1c and 1g income, Form 8959 lines 2–3, and Schedule 2 lines 5–6 payroll tax when supported.',
    'Form 8959 Additional Medicare Tax and withholding reconciliation, including W-2 box 14 RRTA compensation on line 14 and RRTA withholding on line 23.',
    'Schedule 1-A qualified-tip and qualified-overtime deductions where documented.',
    'Reported 2025 Form 4952 lines 1–8 and resulting Schedule D Tax Worksheet line 16 arithmetic when the exact Form lines are supplied.',
  ],
  dependencies: [
    'Federal 2025 filing-status facts and valid employment SSN facts.',
    'Reconciled Form W-2 box data and, when selected, Schedule C, 8995, 8960, Schedule A, and Schedule 8812 facts.',
  ],
  affectedWorksheets: ['Form W-2 box reconciliation', 'Form 4137', 'Form 8919', 'Form 8959', 'Form 4952', 'Schedule D Tax Worksheet', 'Schedule 1-A', 'Schedule SE', 'Form 8995', 'Form 8960', 'Schedule A', 'Schedule 8812'],
  affectedForms: ['Form 1040', 'Form W-2', 'Form W-2c', 'Form 4137', 'Form 8919', 'Form 8959', 'Form 4952', 'Schedule D', 'Schedule 2', 'Schedule 1-A', 'Schedule SE', 'Form 8995', 'Form 8960', 'Schedule A', 'Schedule 8812'],
  authorities: [...FEDERAL_W2_2025_AUTHORITIES],
  implementation: {
    module: '@/engines/tax/accuracy/federal-w2-accuracy',
    exportName: 'calculateFederalW2Accuracy',
    calculationRevision: '2025.13.0',
    precisionPolicy: 'integer cents; Schedule 1-A and Schedule A whole-dollar branch inputs are validated explicitly',
  },
  testEvidence: {
    unitTests: ['tests/tax-phase2-w2-accuracy.test.ts'],
    officialExamples: ['Form W-2/W-3 2025 reporting examples', 'Form 4137 2025 lines 1-13', 'Form 8919 2025 lines 1-13', 'Form 8959 2025 published examples 5 and 6, including separate RRTA thresholds', 'Schedule 1-A 2025 lines 1-21'],
    goldenScenarios: ['FED-W2-001 through FED-W2-060', 'W2-BND-*', 'W2-X-001 through W2-X-008', 'PH2-GOLD-FORM8959-RRTA-SINGLE-001', 'PH2-GOLD-SS-MULTI-EMPLOYER-2025-MFJ-001'],
    crossYearTests: ['Distinct 2024, 2025, and 2026 annual packages; source-bound multi-employer Social Security and Additional Medicare vectors for each year; Form 4137 is source-backed for 2024/2025 and provisional from retained 2026 IRS draft forms; Form 8919 is source-backed for 2024/2025 and provisional from retained 2026 IRS draft forms; RRTA Form 8959 remains 2025-only.'],
    worksheetTests: ['Form 4137, Form 8919, Form 8959 including RRTA lines 14-17/23-24, Schedule 1-A, Schedule A SALT, Form 8995 simple computation, Form 8960, Form 8812'],
  },
  authorId: 'taxlayer-phase2-implementation',
  approvals: [],
});

/**
 * Annual source maps are intentionally separate. A statutory rate being
 * similar in another year is never a reason to reuse a prior-year authority.
 */
export const FEDERAL_W2_2024_AUTHORITIES: readonly TaxAuthorityCitation[] = deepFreeze([
  {
    id: 'irs.w2-w3-instructions.2024', authorityType: 'irs_form_instruction', title: '2024 General Instructions for Forms W-2 and W-3',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/iw2w3--2024.pdf', locator: 'Boxes 1 through 8; $168,600 Social Security wage base; $10,453.20 maximum employee Social Security withholding; excess withholding across multiple employers is claimed on Form 1040', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2024-12-01', retrievedAt: '2026-10-24', contentSha256: '1eae396d17506e188e6061776730e7610e1a6847fa9683a97b860fa27bc92d79',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/iw2w3--2024.pdf',
  },
  {
    id: 'irs.form-8959.2024', authorityType: 'irs_form_instruction', title: 'Form 8959, Additional Medicare Tax, tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8959--2024.pdf', locator: 'Lines 1–7 (Form 8919 line 6 and Additional Medicare Tax), line 18 Schedule 2 transfer, and lines 19–24 withholding reconciliation', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2024-04-30', retrievedAt: '2026-10-24', contentSha256: 'b8375fc44add4ea928d7d5b14e840ef66420cda1f6a41e37d58cc13284c8f00d',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/f8959--2024.pdf',
  },
  {
    id: 'irs.form-8919.2024', authorityType: 'irs_form_instruction', title: 'Form 8919, Uncollected Social Security and Medicare Tax on Wages, tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f8919--2024.pdf', locator: 'Reason codes A, C, G, and H; lines 1–13; $168,600 wage base; Form 1040 line 1g; Form 8959 line 3; Schedule 2 line 6',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2024-04-30', retrievedAt: '2026-10-24',
    contentSha256: 'ca35282e384ccc4d4e135286a42a2388df7f13b8a7a52c6c3ce679885937d05a',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/f8919--2024.pdf',
  },
  {
    id: 'irs.schedule-se-form.2024', authorityType: 'irs_form_instruction', title: 'Schedule SE (Form 1040), Self-Employment Tax, tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f1040sse--2024.pdf', locator: 'Part I line 8c, Form 8919 line 10 wages subject to Social Security tax',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2024-10-22', retrievedAt: '2026-10-24',
    contentSha256: 'ac8ba97e554b67275d0e888d709e0ecadc9b45634c52cd934fa9bdcfd15179b0',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/f1040sse--2024.pdf',
  },
  {
    id: 'irs.schedule-se-instructions.2024', authorityType: 'irs_form_instruction', title: 'Instructions for Schedule SE (Form 1040), tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sse--2024.pdf', locator: 'Schedule SE line 8c and shared Social Security wage-base calculations',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2024-10-30', retrievedAt: '2026-10-24',
    contentSha256: '8cc5629c3032491e06b72c968f7dae958e1473d744d7f0a8fd808c71cda7a30b',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/i1040sse--2024.pdf',
  },
  {
    id: 'irs.form-4137.2024', authorityType: 'irs_form_instruction', title: 'Form 4137, Social Security and Medicare Tax on Unreported Tip Income, tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f4137--2024.pdf', locator: 'Lines 1–13; timely December tip reporting across calendar years; $168,600 Social Security wage base',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2024-04-30', retrievedAt: '2026-10-23',
    contentSha256: '38f00f6c85879b5b0656eba1b72e0e9c4fee665c55fce641f5813171334b96fe',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/f4137--2024.pdf',
  },
  {
    id: 'irs.form-8959-instructions.2024', authorityType: 'irs_form_instruction', title: 'Instructions for Form 8959, Additional Medicare Tax, tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8959--2024.pdf', locator: 'Threshold Amounts for Additional Medicare Tax; qualifying surviving spouse',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2024-11-12', retrievedAt: '2026-10-06', contentSha256: '0dae91b288e9f3bc59e21758fd80c96440ee5f3baa133d3ee9dbbebebf81c6f8',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/i8959--2024.pdf',
  },
  {
    id: 'irs.form-1040-instructions.2024', authorityType: 'irs_form_instruction', title: 'Instructions for Form 1040, tax computation and QSS standard deduction, tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040gi--2024.pdf', locator: 'Line 16 Tax Table below $100,000 and Tax Computation Worksheet at $100,000 or more; Qualified Dividends and Capital Gain Tax Worksheet; QSS tax-table column; standard deduction',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2024-12-01', retrievedAt: '2026-10-06', contentSha256: '0ae53ed5020d69e6571d40cd7955b7735f44a28df483626d128628d2810e93d4',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/i1040gi--2024.pdf',
  },
  {
    id: 'irs.schedule-d-instructions.2024', authorityType: 'irs_form_instruction', title: 'Instructions for Schedule D (Form 1040), tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sd--2024.pdf', locator: 'Schedule D Tax Worksheet, lines 1 through 47; Qualified Dividends and Capital Gain Tax Worksheet instructions and Schedule D lines 15, 16, 18, and 19', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2024-12-01', retrievedAt: '2026-10-23', contentSha256: '430790bd2be8c79cacdc8e27828f41f7c2d63609cf286f4161a379473d512f06',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/i1040sd--2024.pdf',
  },
  {
    id: 'irs.form.4952.investment-interest.2024', authorityType: 'irs_form_instruction', title: 'Form 4952 (2024) — Investment Interest Expense Deduction',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/f4952--2024.pdf', locator: 'Lines 1–8 and instructions for lines 4e/4g; reported investment-interest limitation and capital-gain tax election inputs to the Schedule D Tax Worksheet', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2024-11-12', retrievedAt: '2026-10-23', contentSha256: '173c1e8618c88e6af4bcbfe66ba34a8e6d3281a2a0fb479cb17a9f5698e7cbb0',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/f4952--2024.pdf',
  },
  {
    id: 'irs.rev-proc.2023-34', authorityType: 'irs_revenue_procedure', title: 'Rev. Proc. 2023-34, 2024 inflation-adjusted tax items',
    canonicalUrl: 'https://www.irs.gov/irb/2023-48_IRB', locator: 'Section 3.01, .03, .06, .15, and .16', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2023-11-09', retrievedAt: '2026-08-15', contentSha256: '89e567909f6102d7e49259bb5d33e15ea5ea28592b2b56a5268abe06f458d46a',
  },
  {
    id: 'irs.schedule-a-instructions.2024', authorityType: 'irs_form_instruction', title: 'Instructions for Schedule A (Form 1040), tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040sca--2024.pdf', locator: 'Line 5e, state and local tax deduction limit', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2024-12-01', retrievedAt: '2026-08-15', contentSha256: 'a8d762028c317629e841e4b600a1f6d55b41a9b778bce7e07726205187d3a599',
  },
  {
    id: 'irs.form-8995-instructions.2024', authorityType: 'irs_form_instruction', title: 'Instructions for Form 8995, Qualified Business Income Deduction, tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8995--2024.pdf', locator: 'Purpose, taxable-income limitation, and QBI limitation', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2024-12-01', retrievedAt: '2026-08-16', contentSha256: 'fb99c8d2a74b4fcbd7cd6fd085e4733dcb40dfaa167121c5f7a6e69a1a16eb95',
  },
  {
    id: 'irs.form-8960-instructions.2024', authorityType: 'irs_form_instruction', title: 'Instructions for Form 8960, Net Investment Income Tax, tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i8960--2024.pdf', locator: 'Line 14 threshold and line 17 NIIT computation', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2024-12-01', retrievedAt: '2026-08-16', contentSha256: 'b2befeae2ec440ab3475e8ebad50df87a308a26512c989c8f9301938a14cb9a9',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/i8960--2024.pdf',
  },
  {
    id: 'irs.schedule-8812-instructions.2024', authorityType: 'irs_form_instruction', title: 'Instructions for Schedule 8812 (Form 1040), tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/i1040s8--2024.pdf', locator: 'Child Tax Credit amount, SSN requirements, and phaseout', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2024-12-01', retrievedAt: '2026-08-16', contentSha256: '90a5507b485f6e8c5ebb7aaaca0d9f999a0ad709269ac22c48320992d25f8d60',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/i1040s8--2024.pdf',
  },
  {
    id: 'irs.pub-596.2024', authorityType: 'irs_publication', title: 'Publication 596, Earned Income Credit, tax year 2024',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/p596--2024.pdf', locator: 'EITC table and filing-status rules',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2024-12-01', retrievedAt: '2026-10-06', contentSha256: 'e422d1fa90fe8b6eef48b6b2b474dc7081f7d092f932bec0b93e5cfb77ba00e6',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/p596--2024.pdf',
  },
]);

export const FEDERAL_W2_2026_AUTHORITIES: readonly TaxAuthorityCitation[] = deepFreeze([
  {
    id: 'irs.w2-w3-instructions.2026', authorityType: 'irs_form_instruction', title: '2026 General Instructions for Forms W-2 and W-3',
    canonicalUrl: 'https://www.irs.gov/pub/irs-prior/iw2w3--2026.pdf', locator: 'Boxes 3, 4, and 7; box 12 code TP cash tips; box 14b Treasury tipped-occupation codes (up to two; code 000 when any reported tips are from a nonqualifying occupation); $184,500 Social Security wage base; $11,439 maximum employee Social Security withholding; excess withholding across multiple employers is claimed on Form 1040', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2026-01-30', retrievedAt: '2026-10-24', contentSha256: 'd16b9f506f039f5af24f01fad699b0b60d392ac7920fcff528c7d97740c792b6',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/iw2w3--2026.pdf',
  },
  {
    id: 'irs.tipped-occupations.list.2026', authorityType: 'irs_publication', title: 'IRS List of Occupations that Receive Tips for tax year 2026',
    canonicalUrl: 'https://www.irs.gov/forms-pubs/occupations-that-customarily-and-regularly-received-tips-on-or-before-dec-31-2024', locator: 'Treasury Tipped Occupation Codes 101–810; 71 listed occupations; 2026 W-2/W-3 instructions separately define code 000 for tips from a nonqualifying occupation', jurisdiction: FEDERAL_JURISDICTION,
    retrievedAt: '2026-10-24', contentSha256: '2a7b0dc101a0fd38e82119f635769cef0459aa3972c6ce9dc165e9ff42bdd388',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/tipped-occupations--2026.html',
  },
  {
    id: 'irs.form-4137.2026-draft', authorityType: 'irs_form_instruction', title: 'Draft Form 4137, Social Security and Medicare Tax on Unreported Tip Income, tax year 2026',
    canonicalUrl: 'https://www.irs.gov/pub/irs-dft/f4137--dft.pdf', locator: 'Draft lines 1–13 and page 2 instructions; $184,500 wage base; timely December tip reporting; Form 1040 line 1c, Form 8959 line 2, and Schedule 2 line 5 transfers', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2026-04-20', retrievedAt: '2026-10-24', contentSha256: '5aa2841964470753f5106136dc9d505c9301c024ef683f014ea1f6bec852dbc0',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/f4137--2026-draft.pdf',
  },
  {
    id: 'irs.schedule-1-a.additional-deductions.2026-draft', authorityType: 'irs_form_instruction', title: 'Draft Schedule 1-A (Form 1040), Additional Deductions, tax year 2026',
    canonicalUrl: 'https://www.irs.gov/pub/irs-dft/f1040s1a--dft.pdf', locator: 'Early-release draft; Part II qualified tips inputs, including Form 4137 line 1 column (c), occupation and trade-or-business qualification, and lines 9–15 deduction computation', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2026-09-04', retrievedAt: '2026-10-24', contentSha256: 'e22aec7feb2f5b734e16ee74d70acfdfdc0d66a5292f69cf0ced3b87543d95ac',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/f1040s1a--2026-draft.pdf',
  },
  {
    id: 'irs.treasury-reg.1.224-1.final.2026', authorityType: 'treasury_regulation', title: 'TD 10044, Occupations that Customarily and Regularly Received Tips; Definition of Qualified Tips',
    canonicalUrl: 'https://www.irs.gov/irb/2026-18_IRB', locator: '26 C.F.R. § 1.224-1(a)-(j): qualified-tip definition, reporting condition, $25,000 cap and MAGI phaseout; occupation list; valid SSN and joint-return conditions; paragraph (g) reserved; applicable to tax years beginning after December 31, 2024',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2026-04-13', retrievedAt: '2026-10-24',
    contentSha256: '7a424e393915da2218968067bcd0a1c1ab758e13102c07796e2ca37a4b1f6cb0',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/irb26-18.pdf',
  },
  {
    id: 'irs.rev-proc.2025-32', authorityType: 'irs_revenue_procedure', title: 'Rev. Proc. 2025-32, 2026 inflation-adjusted tax items',
    canonicalUrl: 'https://www.irs.gov/irb/2025-45_IRB', locator: 'Section 3.01, .03, .06, .15, and .16', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-10-09', retrievedAt: '2026-08-15', contentSha256: '9d0b8eb6d8d4714e67cf827a76c07bdbf71239b8411eb5e4cef11168b43a1d11',
  },
  {
    id: 'ssa.contribution-benefit-base.2026', authorityType: 'ssa_publication', title: 'Social Security Administration, Contribution and Benefit Base for 2026',
    canonicalUrl: 'https://www.ssa.gov/OACT/cola/cbb.html', locator: '2026 contribution and benefit base; employee OASDI rate', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2025-10-24', retrievedAt: '2026-08-15', contentSha256: '84265df672b85a1cee850479892c028a7840eb40b852c3ded2505e8c24f7bc3d',
  },
  {
    id: 'ssa.efw2.2026', authorityType: 'ssa_publication', title: 'SSA Electronic Filing W-2/W-3 Specifications, tax year 2026 changes',
    canonicalUrl: 'https://www.ssa.gov/employer/efw/26efw2.pdf', locator: '2026 Social Security wage base and new Form W-2 code changes', jurisdiction: FEDERAL_JURISDICTION,
    publishedAt: '2026-06-30', retrievedAt: '2026-08-15', contentSha256: '37868f0cc214885f7073dd8ca37c57ec1b0e3a20e2142cd88333d4bb675e2c4a',
  },
  {
    id: 'irs.form-8919.2026-draft', authorityType: 'irs_form_instruction', title: 'Draft Form 8919, tax year 2026',
    canonicalUrl: 'https://www.irs.gov/pub/irs-dft/f8919--dft.pdf', locator: 'Early-release draft; lines 1–13, 2026 wage base, and Form 1040 line 1g, Form 8959 line 3, and Schedule 2 line 6 transfers',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2026-05-18', retrievedAt: '2026-10-24',
    contentSha256: '75f93ccf99e6c06effb2d880909e6c90b194703aa10abdbcbf9a3d3f09885bbf',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/f8919--2026-draft.pdf',
  },
  {
    id: 'irs.form-8959.2026-draft', authorityType: 'irs_form_instruction', title: 'Draft Form 8959, tax year 2026',
    canonicalUrl: 'https://www.irs.gov/pub/irs-dft/f8959--dft.pdf', locator: 'Early-release draft; lines 1–7 include Form 8919 line 6 and Additional Medicare Tax; lines 14–24 are outside the supported RRTA slice',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2026-05-29', retrievedAt: '2026-10-24',
    contentSha256: '8f663b2ca3dd052537a4d8aea4ae9aada0606b0f7dc7711fa8948489ef870d2f',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/f8959--2026-draft.pdf',
  },
  {
    id: 'irs.form-8959-instructions.2026-draft', authorityType: 'irs_form_instruction', title: 'Draft Instructions for Form 8959, tax year 2026',
    canonicalUrl: 'https://www.irs.gov/pub/irs-dft/i8959--dft.pdf', locator: 'Early-release draft; Additional Medicare Tax thresholds and Form 8919 wage coordination',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2026-08-31', retrievedAt: '2026-10-24',
    contentSha256: 'c5b1661eeb6cb33be840a0a01616d477d2731d2b3928e1bcd3fa13b1494bbaf1',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/i8959--2026-draft.pdf',
  },
  {
    id: 'irs.schedule-se-form.2026-draft', authorityType: 'irs_form_instruction', title: 'Draft Schedule SE (Form 1040), tax year 2026',
    canonicalUrl: 'https://www.irs.gov/pub/irs-dft/f1040sse--dft.pdf', locator: 'Early-release draft; Part I line 8c Form 8919 line 10 wages subject to Social Security tax',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2026-05-21', retrievedAt: '2026-10-24',
    contentSha256: 'a59fa5dcf2f0a8a5a71c46aa3837e9e8e605eeecc0a666bcb784a368900d141c',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/f1040sse--2026-draft.pdf',
  },
  {
    id: 'irs.schedule-se-instructions.2026-draft', authorityType: 'irs_form_instruction', title: 'Draft Instructions for Schedule SE (Form 1040), tax year 2026',
    canonicalUrl: 'https://www.irs.gov/pub/irs-dft/i1040sse--dft.pdf', locator: 'Early-release draft; Schedule SE Part I line 8c and wage-base calculations',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2026-08-14', retrievedAt: '2026-10-24',
    contentSha256: '8c6b42b7d5852813bd03030c05afcd7d3126f3271a463ed007918165a0e388d3',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/i1040sse--2026-draft.pdf',
  },
  {
    id: 'irs.form-1040.2026-draft', authorityType: 'irs_form_instruction', title: 'Draft Form 1040, tax year 2026',
    canonicalUrl: 'https://www.irs.gov/pub/irs-dft/f1040--dft.pdf', locator: 'Early-release draft; line 1g reports Form 8919 line 6 wages',
    jurisdiction: FEDERAL_JURISDICTION, publishedAt: '2026-08-19', retrievedAt: '2026-10-24',
    contentSha256: 'e044e765ace334c76bda7910bd3193fc813c7789d06340124359b885c98d58d0',
    sourceEvidenceStatus: 'verified_snapshot', immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/f1040--2026-draft.pdf',
  },
]);

function annualRule(
  taxYear: SupportedFederalW2AccuracyTaxYear,
  suffix: string,
  authorityIds: readonly string[],
  dependencies: readonly string[],
  formulaId: string,
  ruleVersion = `${taxYear}.1.0`,
): TaxRuleDefinition {
  return {
    id: `federal.${taxYear}.w2.${suffix}`,
    taxYear,
    jurisdiction: FEDERAL_JURISDICTION,
    effectiveStart: `${taxYear}-01-01`,
    expirationDate: `${taxYear}-12-31`,
    version: ruleVersion,
    status: 'active',
    authorityIds,
    dependencies,
    implementation: {
      module: '@/engines/tax/accuracy/federal-w2-accuracy',
      formulaId,
      precisionPolicy: 'integer cents; form-specific whole-dollar boundaries are rejected instead of rounded silently',
    },
  };
}

function createAnnualW2Rules(
  taxYear: 2024 | 2026,
  authority: {
    readonly wage: string;
    readonly inflation: string;
    readonly medicare?: string;
    readonly medicareInstructions?: string;
    readonly filingStatus?: string;
    readonly scheduleDInstructions?: string;
    readonly form4952?: string;
    readonly form4137?: string;
    readonly schedule1A?: string;
    readonly form8919?: string;
    readonly scheduleSEForm?: string;
    readonly scheduleSEInstructions?: string;
    readonly tippedOccupations?: string;
    readonly salt?: string;
    readonly qbi?: string;
    readonly niit?: string;
    readonly ctc?: string;
    readonly eitc?: string;
  },
): readonly TaxRuleDefinition[] {
  const root = `federal.${taxYear}.w2`;
  const medicareAuthorityIds = [authority.medicare, authority.medicareInstructions]
    .filter((id): id is string => Boolean(id));
  const rules: TaxRuleDefinition[] = [
    annualRule(taxYear, 'corrected-w2-resolution', [authority.wage], [], 'w2c-replacement-resolution-v1'),
    annualRule(taxYear, 'compensation-classification', [authority.wage], [`${root}.corrected-w2-resolution`], 'w2-box-classification-v1'),
    annualRule(taxYear, 'social-security-wage-base', [authority.wage], [`${root}.compensation-classification`], 'per-recipient-wage-base-v1', taxYear === 2026 ? '2026.2.0' : undefined),
    annualRule(taxYear, 'social-security-multiple-employer-credit', [authority.wage], [`${root}.social-security-wage-base`], 'multi-employer-excess-credit-v1', taxYear === 2026 ? '2026.2.0' : undefined),
    annualRule(taxYear, 'additional-medicare', medicareAuthorityIds.length > 0 ? medicareAuthorityIds : [authority.wage], [`${root}.compensation-classification`], 'form-8959-wage-and-se-coordination-v1'),
    annualRule(taxYear, 'standard-deduction-and-rate-table', [authority.inflation, ...(authority.filingStatus ? [authority.filingStatus] : [])], [], `${taxYear}-rate-table-and-deduction-v1`),
    annualRule(taxYear, 'salt', authority.salt ? [authority.salt] : [authority.inflation], [], 'schedule-a-salt-cap-and-phaseout-v1'),
  ];

  if (taxYear === 2024 && authority.filingStatus) {
    if (authority.form4137 && authority.medicare) {
      rules.push(annualRule(
        taxYear,
        'form-4137-unreported-tip-tax',
        [authority.form4137, authority.medicare, authority.filingStatus],
        [`${root}.social-security-wage-base`],
        'form-4137-lines-1-13-cross-year-december-v1',
        '2024.1.0',
      ));
    }
    if (authority.form8919 && authority.medicare && authority.scheduleSEForm) {
      rules.push(annualRule(
        taxYear,
        'form-8919-uncollected-wage-tax',
        [authority.form8919, authority.medicare, authority.filingStatus, authority.scheduleSEForm, ...(authority.scheduleSEInstructions ? [authority.scheduleSEInstructions] : [])],
        [`${root}.social-security-wage-base`, ...(authority.form4137 ? [`${root}.form-4137-unreported-tip-tax`] : [])],
        'form-8919-lines-1-13-form-1040-form8959-schedule-se-v1',
        '2024.1.0',
      ));
    }
    rules.push(annualRule(
      taxYear,
      'form-1040-line16-tax-computation',
      [authority.filingStatus],
      [`${root}.standard-deduction-and-rate-table`],
      'form1040-source-tax-table-under-100k-worksheet-otherwise-v2',
      '2024.2.0',
    ), annualRule(
      taxYear,
      'form-1040-qualified-dividends-capital-gain-tax-worksheet',
      [authority.filingStatus, ...(authority.scheduleDInstructions ? [authority.scheduleDInstructions] : [])],
      [`${root}.form-1040-line16-tax-computation`],
      'form1040-qualified-dividends-capital-gain-tax-worksheet-v2',
      '2024.2.0',
    ));
    if (authority.scheduleDInstructions) {
      if (authority.form4952) {
        rules.push(annualRule(
          taxYear,
          'form-4952-schedule-d-integration',
          [authority.form4952, authority.scheduleDInstructions],
          [`${root}.form-1040-line16-tax-computation`],
          'form-4952-lines-1-through-8-and-schedule-d-lines-3-through-6-v1',
          '2024.1.0',
        ));
      }
      rules.push(annualRule(
        taxYear,
        'schedule-d-tax-worksheet',
        [authority.scheduleDInstructions, authority.filingStatus, ...(authority.form4952 ? [authority.form4952] : [])],
        [`${root}.form-1040-line16-tax-computation`, ...(authority.form4952 ? [`${root}.form-4952-schedule-d-integration`] : [])],
        authority.form4952
          ? 'schedule-d-tax-worksheet-lines-1-through-47-form-4952-v2'
          : 'schedule-d-tax-worksheet-lines-1-through-47-v1',
        authority.form4952 ? '2024.2.0' : '2024.1.0',
      ));
    }
  }
  if (taxYear === 2026 && authority.form8919 && authority.medicare && authority.filingStatus && authority.scheduleSEForm) {
    rules.push(annualRule(
      taxYear,
      'form-8919-uncollected-wage-tax',
      [authority.form8919, authority.medicare, authority.filingStatus, authority.scheduleSEForm, ...(authority.scheduleSEInstructions ? [authority.scheduleSEInstructions] : [])],
      [`${root}.social-security-wage-base`],
      'form-8919-lines-1-13-form-1040-form8959-schedule-se-draft-v1',
      '2026.1.0',
    ));
  }
  if (taxYear === 2026 && authority.form4137 && authority.medicare && authority.filingStatus) {
    rules.push(annualRule(
      taxYear,
      'form-4137-unreported-tip-tax',
      [authority.form4137, authority.medicare, authority.filingStatus, ...(authority.schedule1A ? [authority.schedule1A] : [])],
      [`${root}.social-security-wage-base`],
      'form-4137-lines-1-13-draft-2026-schedule-1a-review-v1',
      '2026.2.0',
    ));
  }
  if (taxYear === 2026 && authority.tippedOccupations) {
    rules.push(annualRule(
      taxYear,
      'tipped-occupation-code-recognition',
      [authority.wage, authority.tippedOccupations],
      [`${root}.compensation-classification`],
      'irs-tipped-occupation-code-list-2026-v1',
      '2026.3.0',
    ));
  }
  if (authority.qbi && authority.niit && authority.ctc) {
    rules.push(
      annualRule(taxYear, 'qbi-simple-computation', [authority.qbi], [`${root}.standard-deduction-and-rate-table`], 'form-8995-simple-computation-v1'),
      annualRule(taxYear, 'niit', [authority.niit], [], 'form-8960-niit-v1'),
      annualRule(taxYear, 'child-tax-credit', [authority.ctc], [`${root}.standard-deduction-and-rate-table`], 'schedule-8812-nonrefundable-ctc-v1'),
      annualRule(taxYear, 'eitc-max-band', [authority.eitc ?? authority.inflation], [`${root}.standard-deduction-and-rate-table`], `${taxYear}-eitc-max-band-v1`),
    );
  }
  return deepFreeze(rules);
}

export const FEDERAL_W2_2024_RULES = createAnnualW2Rules(2024, {
  wage: 'irs.w2-w3-instructions.2024', medicare: 'irs.form-8959.2024', medicareInstructions: 'irs.form-8959-instructions.2024', filingStatus: 'irs.form-1040-instructions.2024', scheduleDInstructions: 'irs.schedule-d-instructions.2024', form4952: 'irs.form.4952.investment-interest.2024', form4137: 'irs.form-4137.2024', form8919: 'irs.form-8919.2024', scheduleSEForm: 'irs.schedule-se-form.2024', inflation: 'irs.rev-proc.2023-34', salt: 'irs.schedule-a-instructions.2024',
  qbi: 'irs.form-8995-instructions.2024', niit: 'irs.form-8960-instructions.2024', ctc: 'irs.schedule-8812-instructions.2024', eitc: 'irs.pub-596.2024',
});
export const FEDERAL_W2_2026_RULES = createAnnualW2Rules(2026, {
  wage: 'irs.w2-w3-instructions.2026', inflation: 'irs.rev-proc.2025-32', salt: 'irs.rev-proc.2025-32',
  medicare: 'irs.form-8959.2026-draft', medicareInstructions: 'irs.form-8959-instructions.2026-draft',
  filingStatus: 'irs.form-1040.2026-draft', form4137: 'irs.form-4137.2026-draft',
  schedule1A: 'irs.schedule-1-a.additional-deductions.2026-draft', form8919: 'irs.form-8919.2026-draft',
  tippedOccupations: 'irs.tipped-occupations.list.2026',
  scheduleSEForm: 'irs.schedule-se-form.2026-draft', scheduleSEInstructions: 'irs.schedule-se-instructions.2026-draft',
});
export const FEDERAL_W2_2024_RULE_IDS = FEDERAL_W2_2024_RULES.map((entry) => entry.id);
export const FEDERAL_W2_2026_RULE_IDS = FEDERAL_W2_2026_RULES.map((entry) => entry.id);

function createAnnualW2RulePackage(
  taxYear: 2024 | 2026,
  rules: readonly TaxRuleDefinition[],
  authorities: readonly TaxAuthorityCitation[],
  planningYearOnly: boolean,
): TaxRulePackageManifest {
  const supportsForm8919 = rules.some(({ id }) => id.endsWith('.form-8919-uncollected-wage-tax'));
  const supportsForm4137 = rules.some(({ id }) => id.endsWith('.form-4137-unreported-tip-tax'));
  return deepFreeze({
    id: `federal-w2-compensation-${taxYear}`,
    version: taxYear === 2024 ? '2024.8.0' : taxYear === 2026 && (supportsForm8919 || supportsForm4137) ? '2026.8.0' : `${taxYear}.1.0`,
    status: 'in_review',
    jurisdiction: FEDERAL_JURISDICTION,
    taxYear,
    effectiveStart: `${taxYear}-01-01`,
    effectiveEnd: `${taxYear}-12-31`,
    ruleIds: rules.map((definition) => definition.id),
    appliesWhen: [
      `U.S. federal ${taxYear} Form W-2 employment compensation facts are complete.`,
      planningYearOnly ? 'Planning only: the tax year and final return instructions are not complete.' : 'No unsupported employment-tax or specialized form pathway is present.',
    ],
    produces: [
      'W-2 wage, Social Security, Medicare, Additional Medicare, withholding, and rate-table trace.',
      ...(supportsForm4137 ? ['Year-specific Form 4137 lines 1–13; 2026 draft results are provisional.'] : []),
      ...(taxYear === 2026 && supportsForm4137 ? ['Positive 2026 W-2/Form 4137 tips expose a source-only draft Schedule 1-A trace; a separate reviewed-input candidate-line replay is not connected to intake, and all W-2 tax outputs remain blocked pending eligibility and return reconciliation.'] : []),
      ...(supportsForm8919 ? ['Year-specific Form 8919 lines 1–13 and W-2 wage-base coordination.'] : []),
    ],
    dependencies: ['Authenticated owner-scoped tax profile and reconciled Form W-2 box data.'],
    affectedWorksheets: [
      'Form W-2 box reconciliation', 'Form 8959', 'Schedule A', 'Form 1040 rate tables',
      ...(supportsForm4137 ? ['Form 4137', 'Schedule 2'] : []),
      ...(taxYear === 2026 && supportsForm4137 ? ['Draft Schedule 1-A Part II (source-only intake trace; reviewed-input candidate lines remain disconnected)'] : []),
      ...(supportsForm8919 ? ['Form 8919', 'Schedule SE'] : []),
    ],
    affectedForms: [
      'Form 1040', 'Form W-2', 'Form W-2c', 'Form 8959', 'Schedule A', 'Schedule D',
      ...(supportsForm4137 ? ['Form 4137', 'Schedule 2'] : []),
      ...(taxYear === 2026 && supportsForm4137 ? ['Draft Schedule 1-A Part II (source-only intake trace; reviewed-input candidate lines remain disconnected)'] : []),
      ...(supportsForm8919 ? ['Form 8919', 'Schedule 2', 'Schedule SE'] : []),
    ],
    authorities: [...authorities],
    implementation: { module: '@/engines/tax/accuracy/federal-w2-accuracy', exportName: 'calculateFederalW2Accuracy', calculationRevision: taxYear === 2024 ? '2024.7.0' : taxYear === 2026 && (supportsForm8919 || supportsForm4137) ? '2026.8.0' : `${taxYear}.1.0`, precisionPolicy: 'integer cents; no implicit form rounding' },
    testEvidence: { unitTests: ['tests/tax-phase2-w2-accuracy.test.ts'], officialExamples: [], goldenScenarios: [`PH2-GOLD-SS-MULTI-EMPLOYER-${taxYear}-MFJ-001`], crossYearTests: ['Source-bound multi-employer Social Security and Additional Medicare liability/withholding fixture for 2024–2026', 'Tax-year-specific W-2 payroll and rate-table boundary fixtures'], worksheetTests: ['W-2, Form 8959, Schedule A, Schedule D, and Form 1040 tax table/qualified-dividend worksheet boundaries'] },
    authorId: 'taxlayer-phase2-implementation',
    approvals: [],
  });
}

export const FEDERAL_W2_2024_RULE_PACKAGE = createAnnualW2RulePackage(2024, FEDERAL_W2_2024_RULES, FEDERAL_W2_2024_AUTHORITIES, false);
export const FEDERAL_W2_2026_RULE_PACKAGE = createAnnualW2RulePackage(2026, FEDERAL_W2_2026_RULES, FEDERAL_W2_2026_AUTHORITIES, true);

export function federalW2RulesForTaxYear(taxYear: SupportedFederalW2AccuracyTaxYear): readonly TaxRuleDefinition[] {
  if (taxYear === 2024) return FEDERAL_W2_2024_RULES;
  if (taxYear === 2025) return FEDERAL_W2_2025_RULES;
  return FEDERAL_W2_2026_RULES;
}

export function federalW2RulePackageForTaxYear(taxYear: SupportedFederalW2AccuracyTaxYear): TaxRulePackageManifest {
  if (taxYear === 2024) return FEDERAL_W2_2024_RULE_PACKAGE;
  if (taxYear === 2025) return FEDERAL_W2_2025_RULE_PACKAGE;
  return FEDERAL_W2_2026_RULE_PACKAGE;
}

type RateBracket = { readonly ceilingCents: number | null; readonly numerator: number; readonly denominator: number };
type RateSchedule = Readonly<Record<FederalW2FilingStatus, readonly RateBracket[]>>;
type CapitalGainsThresholds = Readonly<Record<FederalW2FilingStatus, { readonly zeroRate: number; readonly fifteenRate: number }>>;
type EitcMaximums = Readonly<Record<0 | 1 | 2 | 3, {
  readonly earnedIncomeAmountCents: number;
  readonly maximumCreditCents: number;
  readonly phaseoutStartOtherCents: number;
  readonly phaseoutStartJointCents: number;
  readonly investmentIncomeLimitCents: number;
}>>;

interface FederalW2AnnualRules {
  readonly taxYear: SupportedFederalW2AccuracyTaxYear;
  readonly rateSchedules: RateSchedule;
  readonly standardDeductionCents: Readonly<Record<FederalW2FilingStatus, number>>;
  readonly additionalStandardDeductionCents: { readonly unmarriedOrHead: number; readonly married: number };
  readonly capitalGainsThresholdsCents: CapitalGainsThresholds;
  readonly additionalMedicareThresholdCents: Readonly<Record<FederalW2FilingStatus, number>>;
  readonly netInvestmentIncomeTaxThresholdCents: Readonly<Record<FederalW2FilingStatus, number>>;
  readonly qbiSimpleLimitCents: Readonly<Record<FederalW2FilingStatus, number>>;
  readonly eitcMaximums: EitcMaximums | null;
  readonly childTaxCreditPerChildCents: number | null;
  readonly socialSecurityWageBaseCents: number;
  readonly supportsSchedule1A: boolean;
  readonly supportsEnhancedSeniorDeduction: boolean;
  readonly supportsAdvancedForms: boolean;
  readonly salt: {
    readonly upperCapCents: number;
    readonly mfsUpperCapCents: number;
    readonly floorCents: number;
    readonly mfsFloorCents: number;
    readonly phaseoutThresholdCents: number | null;
    readonly mfsPhaseoutThresholdCents: number | null;
  };
  /** A filed 2026 return must await final-year forms/instructions. */
  readonly planningYearOnly: boolean;
}

const RATE_SCHEDULES_2025: RateSchedule = {
  single: [
    { ceilingCents: 1_192_500, numerator: 10, denominator: 100 },
    { ceilingCents: 4_847_500, numerator: 12, denominator: 100 },
    { ceilingCents: 10_335_000, numerator: 22, denominator: 100 },
    { ceilingCents: 19_730_000, numerator: 24, denominator: 100 },
    { ceilingCents: 25_052_500, numerator: 32, denominator: 100 },
    { ceilingCents: 62_635_000, numerator: 35, denominator: 100 },
    { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
  married_jointly: [
    { ceilingCents: 2_385_000, numerator: 10, denominator: 100 },
    { ceilingCents: 9_695_000, numerator: 12, denominator: 100 },
    { ceilingCents: 20_670_000, numerator: 22, denominator: 100 },
    { ceilingCents: 39_460_000, numerator: 24, denominator: 100 },
    { ceilingCents: 50_105_000, numerator: 32, denominator: 100 },
    { ceilingCents: 75_160_000, numerator: 35, denominator: 100 },
    { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
  // The 2025 Form 1040 tax computation worksheet groups QSS with MFJ.
  qualifying_surviving_spouse: [
    { ceilingCents: 2_385_000, numerator: 10, denominator: 100 },
    { ceilingCents: 9_695_000, numerator: 12, denominator: 100 },
    { ceilingCents: 20_670_000, numerator: 22, denominator: 100 },
    { ceilingCents: 39_460_000, numerator: 24, denominator: 100 },
    { ceilingCents: 50_105_000, numerator: 32, denominator: 100 },
    { ceilingCents: 75_160_000, numerator: 35, denominator: 100 },
    { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
  married_separately: [
    { ceilingCents: 1_192_500, numerator: 10, denominator: 100 },
    { ceilingCents: 4_847_500, numerator: 12, denominator: 100 },
    { ceilingCents: 10_335_000, numerator: 22, denominator: 100 },
    { ceilingCents: 19_730_000, numerator: 24, denominator: 100 },
    { ceilingCents: 25_052_500, numerator: 32, denominator: 100 },
    { ceilingCents: 37_580_000, numerator: 35, denominator: 100 },
    { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
  head_of_household: [
    { ceilingCents: 1_700_000, numerator: 10, denominator: 100 },
    { ceilingCents: 6_485_000, numerator: 12, denominator: 100 },
    { ceilingCents: 10_335_000, numerator: 22, denominator: 100 },
    { ceilingCents: 19_730_000, numerator: 24, denominator: 100 },
    { ceilingCents: 25_050_000, numerator: 32, denominator: 100 },
    { ceilingCents: 62_635_000, numerator: 35, denominator: 100 },
    { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
};

const STANDARD_DEDUCTION_CENTS_2025: Readonly<Record<FederalW2FilingStatus, number>> = {
  single: 1_575_000,
  married_jointly: 3_150_000,
  married_separately: 1_575_000,
  head_of_household: 2_362_500,
  qualifying_surviving_spouse: 3_150_000,
};

const CAPITAL_GAINS_THRESHOLDS_CENTS_2025: CapitalGainsThresholds = {
  single: { zeroRate: 4_835_000, fifteenRate: 53_340_000 },
  married_jointly: { zeroRate: 9_670_000, fifteenRate: 60_005_000 },
  married_separately: { zeroRate: 4_835_000, fifteenRate: 30_000_000 },
  head_of_household: { zeroRate: 6_475_000, fifteenRate: 56_670_000 },
  qualifying_surviving_spouse: { zeroRate: 9_670_000, fifteenRate: 60_005_000 },
};

const ADDITIONAL_MEDICARE_THRESHOLD_CENTS: Readonly<Record<FederalW2FilingStatus, number>> = {
  single: 20_000_000,
  married_jointly: 25_000_000,
  married_separately: 12_500_000,
  head_of_household: 20_000_000,
  qualifying_surviving_spouse: 20_000_000,
};

const NET_INVESTMENT_INCOME_TAX_THRESHOLD_CENTS: Readonly<Record<FederalW2FilingStatus, number>> = {
  single: 20_000_000,
  married_jointly: 25_000_000,
  married_separately: 12_500_000,
  head_of_household: 20_000_000,
  qualifying_surviving_spouse: 25_000_000,
};

const QBI_SIMPLE_LIMIT_CENTS_2025: Readonly<Record<FederalW2FilingStatus, number>> = {
  single: 19_730_000,
  married_jointly: 39_460_000,
  married_separately: 19_730_000,
  head_of_household: 19_730_000,
  // Form 8995 uses the lower threshold for QSS as an "all other return".
  qualifying_surviving_spouse: 19_730_000,
};

const EITC_MAXIMUMS_2025: EitcMaximums = {
  0: { earnedIncomeAmountCents: 849_000, maximumCreditCents: 64_900, phaseoutStartOtherCents: 1_062_000, phaseoutStartJointCents: 1_773_000, investmentIncomeLimitCents: 1_195_000 },
  1: { earnedIncomeAmountCents: 1_273_000, maximumCreditCents: 432_800, phaseoutStartOtherCents: 2_335_000, phaseoutStartJointCents: 3_047_000, investmentIncomeLimitCents: 1_195_000 },
  2: { earnedIncomeAmountCents: 1_788_000, maximumCreditCents: 715_200, phaseoutStartOtherCents: 2_335_000, phaseoutStartJointCents: 3_047_000, investmentIncomeLimitCents: 1_195_000 },
  3: { earnedIncomeAmountCents: 1_788_000, maximumCreditCents: 804_600, phaseoutStartOtherCents: 2_335_000, phaseoutStartJointCents: 3_047_000, investmentIncomeLimitCents: 1_195_000 },
} as const;

const RATE_SCHEDULES_2024: RateSchedule = {
  single: [
    { ceilingCents: 1_160_000, numerator: 10, denominator: 100 }, { ceilingCents: 4_715_000, numerator: 12, denominator: 100 }, { ceilingCents: 10_052_500, numerator: 22, denominator: 100 }, { ceilingCents: 19_195_000, numerator: 24, denominator: 100 }, { ceilingCents: 24_372_500, numerator: 32, denominator: 100 }, { ceilingCents: 60_935_000, numerator: 35, denominator: 100 }, { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
  married_jointly: [
    { ceilingCents: 2_320_000, numerator: 10, denominator: 100 }, { ceilingCents: 9_430_000, numerator: 12, denominator: 100 }, { ceilingCents: 20_105_000, numerator: 22, denominator: 100 }, { ceilingCents: 38_390_000, numerator: 24, denominator: 100 }, { ceilingCents: 48_745_000, numerator: 32, denominator: 100 }, { ceilingCents: 73_120_000, numerator: 35, denominator: 100 }, { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
  qualifying_surviving_spouse: [
    { ceilingCents: 2_320_000, numerator: 10, denominator: 100 }, { ceilingCents: 9_430_000, numerator: 12, denominator: 100 }, { ceilingCents: 20_105_000, numerator: 22, denominator: 100 }, { ceilingCents: 38_390_000, numerator: 24, denominator: 100 }, { ceilingCents: 48_745_000, numerator: 32, denominator: 100 }, { ceilingCents: 73_120_000, numerator: 35, denominator: 100 }, { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
  married_separately: [
    { ceilingCents: 1_160_000, numerator: 10, denominator: 100 }, { ceilingCents: 4_715_000, numerator: 12, denominator: 100 }, { ceilingCents: 10_052_500, numerator: 22, denominator: 100 }, { ceilingCents: 19_195_000, numerator: 24, denominator: 100 }, { ceilingCents: 24_372_500, numerator: 32, denominator: 100 }, { ceilingCents: 36_560_000, numerator: 35, denominator: 100 }, { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
  head_of_household: [
    { ceilingCents: 1_655_000, numerator: 10, denominator: 100 }, { ceilingCents: 6_310_000, numerator: 12, denominator: 100 }, { ceilingCents: 10_050_000, numerator: 22, denominator: 100 }, { ceilingCents: 19_195_000, numerator: 24, denominator: 100 }, { ceilingCents: 24_370_000, numerator: 32, denominator: 100 }, { ceilingCents: 60_935_000, numerator: 35, denominator: 100 }, { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
};

const RATE_SCHEDULES_2026: RateSchedule = {
  single: [
    { ceilingCents: 1_240_000, numerator: 10, denominator: 100 }, { ceilingCents: 5_040_000, numerator: 12, denominator: 100 }, { ceilingCents: 10_570_000, numerator: 22, denominator: 100 }, { ceilingCents: 20_177_500, numerator: 24, denominator: 100 }, { ceilingCents: 25_622_500, numerator: 32, denominator: 100 }, { ceilingCents: 64_060_000, numerator: 35, denominator: 100 }, { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
  married_jointly: [
    { ceilingCents: 2_480_000, numerator: 10, denominator: 100 }, { ceilingCents: 10_080_000, numerator: 12, denominator: 100 }, { ceilingCents: 21_140_000, numerator: 22, denominator: 100 }, { ceilingCents: 40_355_000, numerator: 24, denominator: 100 }, { ceilingCents: 51_245_000, numerator: 32, denominator: 100 }, { ceilingCents: 76_870_000, numerator: 35, denominator: 100 }, { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
  qualifying_surviving_spouse: [
    { ceilingCents: 2_480_000, numerator: 10, denominator: 100 }, { ceilingCents: 10_080_000, numerator: 12, denominator: 100 }, { ceilingCents: 21_140_000, numerator: 22, denominator: 100 }, { ceilingCents: 40_355_000, numerator: 24, denominator: 100 }, { ceilingCents: 51_245_000, numerator: 32, denominator: 100 }, { ceilingCents: 76_870_000, numerator: 35, denominator: 100 }, { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
  married_separately: [
    { ceilingCents: 1_240_000, numerator: 10, denominator: 100 }, { ceilingCents: 5_040_000, numerator: 12, denominator: 100 }, { ceilingCents: 10_570_000, numerator: 22, denominator: 100 }, { ceilingCents: 20_177_500, numerator: 24, denominator: 100 }, { ceilingCents: 25_622_500, numerator: 32, denominator: 100 }, { ceilingCents: 38_435_000, numerator: 35, denominator: 100 }, { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
  head_of_household: [
    { ceilingCents: 1_770_000, numerator: 10, denominator: 100 }, { ceilingCents: 6_750_000, numerator: 12, denominator: 100 }, { ceilingCents: 10_570_000, numerator: 22, denominator: 100 }, { ceilingCents: 20_177_500, numerator: 24, denominator: 100 }, { ceilingCents: 25_620_000, numerator: 32, denominator: 100 }, { ceilingCents: 64_060_000, numerator: 35, denominator: 100 }, { ceilingCents: null, numerator: 37, denominator: 100 },
  ],
};

const EITC_MAXIMUMS_2024: EitcMaximums = {
  0: { earnedIncomeAmountCents: 826_000, maximumCreditCents: 63_200, phaseoutStartOtherCents: 1_033_000, phaseoutStartJointCents: 1_725_000, investmentIncomeLimitCents: 1_160_000 },
  1: { earnedIncomeAmountCents: 1_239_000, maximumCreditCents: 421_300, phaseoutStartOtherCents: 2_272_000, phaseoutStartJointCents: 2_964_000, investmentIncomeLimitCents: 1_160_000 },
  2: { earnedIncomeAmountCents: 1_740_000, maximumCreditCents: 696_000, phaseoutStartOtherCents: 2_272_000, phaseoutStartJointCents: 2_964_000, investmentIncomeLimitCents: 1_160_000 },
  3: { earnedIncomeAmountCents: 1_740_000, maximumCreditCents: 783_000, phaseoutStartOtherCents: 2_272_000, phaseoutStartJointCents: 2_964_000, investmentIncomeLimitCents: 1_160_000 },
};

const FEDERAL_W2_ANNUAL_RULES: Readonly<Record<SupportedFederalW2AccuracyTaxYear, FederalW2AnnualRules>> = deepFreeze({
  2024: {
    taxYear: 2024, rateSchedules: RATE_SCHEDULES_2024,
    standardDeductionCents: { single: 1_460_000, married_jointly: 2_920_000, married_separately: 1_460_000, head_of_household: 2_190_000, qualifying_surviving_spouse: 2_920_000 },
    additionalStandardDeductionCents: { unmarriedOrHead: 195_000, married: 155_000 },
    capitalGainsThresholdsCents: { single: { zeroRate: 4_702_500, fifteenRate: 51_890_000 }, married_jointly: { zeroRate: 9_405_000, fifteenRate: 58_375_000 }, married_separately: { zeroRate: 4_702_500, fifteenRate: 29_185_000 }, head_of_household: { zeroRate: 6_300_000, fifteenRate: 55_135_000 }, qualifying_surviving_spouse: { zeroRate: 9_405_000, fifteenRate: 58_375_000 } },
    additionalMedicareThresholdCents: ADDITIONAL_MEDICARE_THRESHOLD_CENTS,
    netInvestmentIncomeTaxThresholdCents: NET_INVESTMENT_INCOME_TAX_THRESHOLD_CENTS,
    qbiSimpleLimitCents: { single: 19_195_000, married_jointly: 38_390_000, married_separately: 19_195_000, head_of_household: 19_195_000, qualifying_surviving_spouse: 19_195_000 },
    eitcMaximums: EITC_MAXIMUMS_2024, childTaxCreditPerChildCents: 200_000, socialSecurityWageBaseCents: 16_860_000,
    supportsSchedule1A: false, supportsEnhancedSeniorDeduction: false, supportsAdvancedForms: true,
    salt: { upperCapCents: 1_000_000, mfsUpperCapCents: 500_000, floorCents: 1_000_000, mfsFloorCents: 500_000, phaseoutThresholdCents: null, mfsPhaseoutThresholdCents: null },
    planningYearOnly: false,
  },
  2025: {
    taxYear: 2025, rateSchedules: RATE_SCHEDULES_2025, standardDeductionCents: STANDARD_DEDUCTION_CENTS_2025,
    additionalStandardDeductionCents: { unmarriedOrHead: 200_000, married: 160_000 }, capitalGainsThresholdsCents: CAPITAL_GAINS_THRESHOLDS_CENTS_2025,
    additionalMedicareThresholdCents: ADDITIONAL_MEDICARE_THRESHOLD_CENTS, netInvestmentIncomeTaxThresholdCents: NET_INVESTMENT_INCOME_TAX_THRESHOLD_CENTS, qbiSimpleLimitCents: QBI_SIMPLE_LIMIT_CENTS_2025,
    eitcMaximums: EITC_MAXIMUMS_2025, childTaxCreditPerChildCents: 220_000, socialSecurityWageBaseCents: 17_610_000,
    supportsSchedule1A: true, supportsEnhancedSeniorDeduction: true, supportsAdvancedForms: true,
    salt: { upperCapCents: 4_000_000, mfsUpperCapCents: 2_000_000, floorCents: 1_000_000, mfsFloorCents: 500_000, phaseoutThresholdCents: 50_000_000, mfsPhaseoutThresholdCents: 25_000_000 },
    planningYearOnly: false,
  },
  2026: {
    taxYear: 2026, rateSchedules: RATE_SCHEDULES_2026,
    standardDeductionCents: { single: 1_610_000, married_jointly: 3_220_000, married_separately: 1_610_000, head_of_household: 2_415_000, qualifying_surviving_spouse: 3_220_000 },
    additionalStandardDeductionCents: { unmarriedOrHead: 205_000, married: 165_000 },
    capitalGainsThresholdsCents: { single: { zeroRate: 4_945_000, fifteenRate: 54_550_000 }, married_jointly: { zeroRate: 9_890_000, fifteenRate: 61_370_000 }, married_separately: { zeroRate: 4_945_000, fifteenRate: 30_685_000 }, head_of_household: { zeroRate: 6_620_000, fifteenRate: 57_960_000 }, qualifying_surviving_spouse: { zeroRate: 9_890_000, fifteenRate: 61_370_000 } },
    additionalMedicareThresholdCents: ADDITIONAL_MEDICARE_THRESHOLD_CENTS,
    netInvestmentIncomeTaxThresholdCents: NET_INVESTMENT_INCOME_TAX_THRESHOLD_CENTS,
    qbiSimpleLimitCents: { single: 20_175_000, married_jointly: 40_350_000, married_separately: 20_175_000, head_of_household: 20_175_000, qualifying_surviving_spouse: 20_175_000 },
    eitcMaximums: null, childTaxCreditPerChildCents: null, socialSecurityWageBaseCents: 18_450_000,
    supportsSchedule1A: false, supportsEnhancedSeniorDeduction: false, supportsAdvancedForms: false,
    salt: { upperCapCents: 4_040_000, mfsUpperCapCents: 2_020_000, floorCents: 1_000_000, mfsFloorCents: 500_000, phaseoutThresholdCents: 50_500_000, mfsPhaseoutThresholdCents: 25_250_000 },
    planningYearOnly: true,
  },
});

function annualRulesForTaxYear(taxYear: number): FederalW2AnnualRules | undefined {
  return FEDERAL_W2_ANNUAL_RULES[taxYear as SupportedFederalW2AccuracyTaxYear];
}

const SOCIAL_SECURITY_RATE = { numerator: 62, denominator: 1000 } as const;
const MEDICARE_RATE = { numerator: 145, denominator: 10_000 } as const;
const ADDITIONAL_MEDICARE_RATE = { numerator: 9, denominator: 1000 } as const;
const SELF_EMPLOYMENT_NET_EARNINGS_RATE = { numerator: 9_235, denominator: 10_000 } as const;
const SELF_EMPLOYMENT_SOCIAL_SECURITY_RATE = { numerator: 124, denominator: 1000 } as const;
const SELF_EMPLOYMENT_MEDICARE_RATE = { numerator: 29, denominator: 1000 } as const;

function isCents(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isValidTippedOccupationCodes(value: unknown): value is readonly string[] {
  return Array.isArray(value)
    && value.length <= 2
    && value.every((code) => typeof code === 'string' && /^\d{3}$/.test(code))
    && new Set(value).size === value.length;
}

function assertWholeDollar(valueCents: number, label: string, blockers: string[]): void {
  if (valueCents % 100 !== 0) {
    blockers.push(`${label} must be a whole-dollar amount for the applicable form worksheet branch; cents are not rounded silently.`);
  }
}

function percentOf(amountCents: number, numerator: number, denominator: number): number {
  return Math.round((amountCents * numerator) / denominator);
}

function sumCents(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function checkedSumCents(values: readonly number[]): number | undefined {
  let total = 0n;
  for (const value of values) {
    if (!isCents(value)) return undefined;
    total += BigInt(value);
    if (total > BigInt(Number.MAX_SAFE_INTEGER)) return undefined;
  }
  return Number(total);
}

function maxZero(value: number): number {
  return Math.max(0, value);
}

interface FederalW2PreferentialLine16Calculation {
  readonly taxCents: number;
  readonly trace: FederalW2Line16WorksheetTrace;
}

type FederalW2PreferentialLine16Result =
  | { readonly calculation: FederalW2PreferentialLine16Calculation }
  | { readonly blocker: string };

type FederalW2Line16WorksheetTrace =
  | FederalW2QualifiedDividendsCapitalGainWorksheetTrace
  | FederalW2ScheduleDTaxWorksheetTrace;

function calculateFederalW2Form4952Worksheet(
  input: FederalW2AccuracyInput,
  blockers: string[],
): FederalForm4952Calculation | undefined {
  const line16Facts = input.preferentialIncomeWorksheetFacts;
  if (input.form4952Facts === undefined && line16Facts?.form4952Filed !== true) return undefined;
  if (input.taxYear !== 2024 && input.taxYear !== 2025) {
    blockers.push('Form 4952 line arithmetic is supported only for tax years 2024 and 2025 in this adapter.');
    return undefined;
  }
  if (!line16Facts?.scheduleDFiled || line16Facts.form4952Filed !== true || input.form4952Facts === undefined) {
    blockers.push(`A filed Form 4952 requires complete ${input.taxYear} Form 4952 line facts and a reconciled Schedule D line 15/16/18/19 path in this adapter.`);
    return undefined;
  }
  if (input.form4952Facts.taxYear !== input.taxYear) {
    blockers.push('Form 4952 tax year must match the W-2 calculation tax year.');
    return undefined;
  }

  const result = input.taxYear === 2024
    ? calculateFederalForm4952_2024(input.form4952Facts as FederalForm4952Input2024)
    : calculateFederalForm4952_2025(input.form4952Facts as FederalForm4952Input2025);
  if (!result.calculation) {
    blockers.push(...result.blockers);
    return undefined;
  }
  blockers.push('Form 4952 reported subtotals are replayed for research only; investment-interest eligibility, source completeness, and election validity remain unverified.');
  return result.calculation;
}

function calculateFederalW2ScheduleDTaxWorksheet(
  input: FederalW2AccuracyInput,
  annualRules: FederalW2AnnualRules,
  taxableIncomeCents: number,
  facts: Extract<FederalW2PreferentialIncomeWorksheetFacts, { scheduleDFiled: true }>,
  form4952: FederalForm4952Calculation | undefined,
): FederalW2PreferentialLine16Result {
  // The caller first blocks tax years without final Form 1040/Schedule D instructions.
  const year = annualRules.taxYear as 2024 | 2025;
  const status = input.filingStatus;
  const zeroRateThresholdCents = annualRules.capitalGainsThresholdsCents[status].zeroRate;
  const fifteenRateThresholdCents = annualRules.capitalGainsThresholdsCents[status].fifteenRate;
  const ordinaryRateThresholdCents = year === 2024
    ? ({ single: 19_195_000, married_jointly: 38_390_000, married_separately: 19_195_000, head_of_household: 19_195_000, qualifying_surviving_spouse: 38_390_000 } as const)[status]
    : ({ single: 19_730_000, married_jointly: 39_460_000, married_separately: 19_730_000, head_of_household: 19_730_000, qualifying_surviving_spouse: 39_460_000 } as const)[status];
  const line16FilingStatus = status === 'qualifying_surviving_spouse' ? 'married_jointly' : status;
  const line1Cents = taxableIncomeCents;
  const line2Cents = input.qualifiedDividendCents ?? 0;
  const line3Cents = form4952?.scheduleDTaxWorksheetLine3Cents ?? 0;
  const line4Cents = form4952?.scheduleDTaxWorksheetLine4Cents ?? 0;
  const line5Cents = maxZero(line3Cents - line4Cents);
  const line6Cents = maxZero(line2Cents - line5Cents);
  const line7Cents = Math.min(facts.scheduleDLine15Cents, facts.scheduleDLine16Cents);
  const line8Cents = Math.min(line3Cents, line4Cents);
  const line9Cents = maxZero(line7Cents - line8Cents);
  const line10Cents = line6Cents + line9Cents;
  const line11Cents = facts.scheduleDLine18Cents + facts.scheduleDLine19Cents;
  const line12Cents = Math.min(line9Cents, line11Cents);
  const line13Cents = maxZero(line10Cents - line12Cents);
  const line14Cents = maxZero(line1Cents - line13Cents);
  const line15Cents = zeroRateThresholdCents;
  const line16Cents = Math.min(line1Cents, line15Cents);
  const line17Cents = Math.min(line14Cents, line16Cents);
  const line18Cents = maxZero(line1Cents - line10Cents);
  const line19Cents = Math.min(line1Cents, ordinaryRateThresholdCents);
  const line20Cents = Math.min(line14Cents, line19Cents);
  const line21Cents = Math.max(line18Cents, line20Cents);
  const line22Cents = maxZero(line16Cents - line17Cents);
  const lines: { line: FederalW2ScheduleDTaxWorksheetTrace['lines'][number]['line']; amountCents: number }[] = [];
  const skippedLines: { line: FederalW2ScheduleDTaxWorksheetTrace['skippedLines'][number]['line']; reason: string }[] = [];
  const addLine = (line: FederalW2ScheduleDTaxWorksheetTrace['lines'][number]['line'], amountCents: number) => {
    lines.push({ line, amountCents });
  };

  [line1Cents, line2Cents, line3Cents, line4Cents, line5Cents, line6Cents, line7Cents, line8Cents, line9Cents,
    line10Cents, line11Cents, line12Cents, line13Cents, line14Cents, line15Cents, line16Cents, line17Cents,
    line18Cents, line19Cents, line20Cents, line21Cents, line22Cents].forEach((amountCents, index) => {
    addLine(String(index + 1) as FederalW2ScheduleDTaxWorksheetTrace['lines'][number]['line'], amountCents);
  });

  let line31Cents = 0;
  let line34Cents = 0;
  let line40Cents = 0;
  let line43Cents = 0;
  let line39Cents = 0;
  if (line1Cents === line16Cents) {
    skippedLines.push({ line: '23-43', reason: 'Schedule D Tax Worksheet lines 23 through 43 are skipped because line 1 equals line 16.' });
  } else {
    const line23Cents = Math.min(line1Cents, line13Cents);
    const line24Cents = line22Cents;
    const line25Cents = maxZero(line23Cents - line24Cents);
    const line26Cents = fifteenRateThresholdCents;
    const line27Cents = Math.min(line1Cents, line26Cents);
    const line28Cents = line21Cents + line22Cents;
    const line29Cents = maxZero(line27Cents - line28Cents);
    const line30Cents = Math.min(line25Cents, line29Cents);
    line31Cents = percentOf(line30Cents, 15, 100);
    const line32Cents = line24Cents + line30Cents;
    const line33Cents = maxZero(line23Cents - line32Cents);
    line34Cents = percentOf(line33Cents, 20, 100);
    [line23Cents, line24Cents, line25Cents, line26Cents, line27Cents, line28Cents, line29Cents, line30Cents, line31Cents,
      line32Cents, line33Cents, line34Cents].forEach((amountCents, index) => {
      addLine(String(index + 23) as FederalW2ScheduleDTaxWorksheetTrace['lines'][number]['line'], amountCents);
    });

    if (facts.scheduleDLine19Cents > 0) {
      const line35Cents = Math.min(line9Cents, facts.scheduleDLine19Cents);
      const line36Cents = line10Cents + line21Cents;
      const line37Cents = line1Cents;
      const line38Cents = maxZero(line36Cents - line37Cents);
      line39Cents = maxZero(line35Cents - line38Cents);
      line40Cents = percentOf(line39Cents, 25, 100);
      [line35Cents, line36Cents, line37Cents, line38Cents, line39Cents, line40Cents].forEach((amountCents, index) => {
        addLine(String(index + 35) as FederalW2ScheduleDTaxWorksheetTrace['lines'][number]['line'], amountCents);
      });
    } else {
      skippedLines.push({ line: '35-40', reason: 'Schedule D line 19 is zero; the instructions skip lines 35 through 40.' });
    }

    if (facts.scheduleDLine18Cents > 0) {
      const line41Cents = line21Cents + line22Cents + line30Cents + line33Cents + line39Cents;
      const line42Cents = maxZero(line1Cents - line41Cents);
      line43Cents = percentOf(line42Cents, 28, 100);
      addLine('41', line41Cents);
      addLine('42', line42Cents);
      addLine('43', line43Cents);
    } else {
      skippedLines.push({ line: '41-43', reason: 'Schedule D line 18 is zero; the instructions skip lines 41 through 43.' });
    }
  }

  const line44Cents = calculateFederalForm1040Line16TaxCents(line21Cents, line16FilingStatus, year);
  const line45Cents = line31Cents + line34Cents + line40Cents + line43Cents + (line44Cents ?? 0);
  const line46Cents = calculateFederalForm1040Line16TaxCents(line1Cents, line16FilingStatus, year);
  if (line44Cents === undefined || line46Cents === undefined) {
    return { blocker: 'The IRS Form 1040 tax-table or Tax Computation Worksheet amount required by the Schedule D Tax Worksheet is unavailable for this tax year.' };
  }
  const line47Cents = Math.min(line45Cents, line46Cents);
  addLine('44', line44Cents);
  addLine('45', line45Cents);
  addLine('46', line46Cents);
  addLine('47', line47Cents);

  return {
    calculation: {
      taxCents: line47Cents,
      trace: deepFreeze({
        form: 'Schedule D Tax Worksheet (Form 1040 line 16)',
        taxYear: year,
        scope: form4952 ? 'reported-form-lines-with-form-4952' : 'reported-form-1040-and-schedule-d-lines-without-form-4952',
        status: 'calculated',
        authorityIds: (form4952
          ? [`irs.schedule-d-instructions.${year}`, `irs.form-1040-instructions.${year}`, ...form4952.authorityIds]
          : [`irs.schedule-d-instructions.${year}`, `irs.form-1040-instructions.${year}`]) as FederalW2ScheduleDTaxWorksheetTrace['authorityIds'],
        lines,
        skippedLines,
        limitations: [
          'The calculation requires reported Schedule D lines 15, 16, 18, and 19; it does not calculate Schedule D or validate source transactions.',
          'Form 4952 amounts are taxpayer-reported line subtotals; the trace does not verify the investment-interest deduction, source transactions, or election validity.',
          'Form 2555, Form 8615, Schedule J, and other special Form 1040 line 16 methods are not supported by this path.',
          'The package remains in review; this worksheet trace does not establish source completeness or filing readiness.',
        ],
      }),
    },
  };
}

function calculateFederalW2PreferentialLine16(
  input: FederalW2AccuracyInput,
  annualRules: FederalW2AnnualRules,
  taxableIncomeCents: number,
  form4952: FederalForm4952Calculation | undefined,
): FederalW2PreferentialLine16Result {
  if (annualRules.taxYear !== 2024 && annualRules.taxYear !== 2025) {
    return { blocker: 'The qualified-dividend worksheet requires final Form 1040 instructions for the tax year; positive-taxable 2026 remains blocked.' };
  }

  const facts = input.preferentialIncomeWorksheetFacts;
  if (!facts) {
    return { blocker: 'Qualified dividends or net long-term capital gain require explicit Form 1040 line 3a/7a and Schedule D line 15/16/18/19 facts before line 16 can be calculated.' };
  }
  if (facts.line16TaxMethod !== 'regular') {
    return { blocker: 'The reported Form 1040 line 16 method is not the regular tax worksheet path supported by this W-2 adapter.' };
  }
  if (facts.form4952Filed !== (form4952 !== undefined)) {
    return { blocker: `The reported Form 4952 filed/not-filed fact must match the supplied ${annualRules.taxYear} Form 4952 line worksheet facts.` };
  }
  if (facts.form4952Filed && !facts.scheduleDFiled) {
    return { blocker: `Form 4952 is supported only with the ${annualRules.taxYear} reconciled Schedule D line 15/16/18/19 path in this adapter.` };
  }
  if (taxableIncomeCents <= 0) {
    return { blocker: 'The IRS instructions direct returns with zero or negative Form 1040 line 15 away from these preferential-income worksheets.' };
  }

  const shortTermCapitalGainCents = input.shortTermCapitalGainCents ?? 0;
  const longTermCapitalGainCents = input.longTermCapitalGainCents ?? 0;
  const qualifiedDividendCents = input.qualifiedDividendCents ?? 0;
  let worksheetCapitalGainCents: number;

  if (facts.scheduleDFiled) {
    const scheduleDValues = [
      facts.scheduleDLine15Cents,
      facts.scheduleDLine16Cents,
      facts.scheduleDLine18Cents,
      facts.scheduleDLine19Cents,
    ];
    if (!scheduleDValues.every(isCents)) {
      return { blocker: 'Schedule D lines 15, 16, 18, and 19 must be explicit non-negative integer-cent amounts for this worksheet path.' };
    }
    if (facts.scheduleDLine15Cents !== longTermCapitalGainCents
      || facts.scheduleDLine16Cents !== longTermCapitalGainCents + shortTermCapitalGainCents) {
      return { blocker: 'The reported Schedule D line 15 and line 16 totals do not reconcile to the explicit short-term and long-term capital gain inputs.' };
    }
    if (facts.scheduleDLine18Cents > 0 || facts.scheduleDLine19Cents > 0 || form4952 !== undefined) {
      if (facts.scheduleDLine15Cents <= 0 || facts.scheduleDLine16Cents <= 0) {
        return { blocker: 'The Schedule D Tax Worksheet requires positive Schedule D lines 15 and 16 when line 18 or line 19 is positive.' };
      }
      return calculateFederalW2ScheduleDTaxWorksheet(input, annualRules, taxableIncomeCents, facts, form4952);
    }
    worksheetCapitalGainCents = facts.scheduleDLine15Cents > 0 && facts.scheduleDLine16Cents > 0
      ? Math.min(facts.scheduleDLine15Cents, facts.scheduleDLine16Cents)
      : 0;
    if (qualifiedDividendCents === 0 && worksheetCapitalGainCents === 0) {
      return { blocker: 'The supplied Schedule D facts do not meet the Form 1040 instructions for using the Qualified Dividends and Capital Gain Tax Worksheet.' };
    }
  } else {
    if (!isCents(facts.form1040Line7aCents)
      || facts.form1040Line7aCents !== longTermCapitalGainCents
      || shortTermCapitalGainCents !== 0) {
      return { blocker: 'When Schedule D is not filed, Form 1040 line 7a must match the capital gain distribution input and short-term capital gain must be zero.' };
    }
    worksheetCapitalGainCents = facts.form1040Line7aCents;
    if (qualifiedDividendCents === 0 && worksheetCapitalGainCents === 0) {
      return { blocker: 'The supplied Form 1040 facts do not meet the instructions for using the Qualified Dividends and Capital Gain Tax Worksheet.' };
    }
  }

  const line4Cents = qualifiedDividendCents + worksheetCapitalGainCents;
  const line5Cents = maxZero(taxableIncomeCents - line4Cents);
  const gainsThresholds = annualRules.capitalGainsThresholdsCents[input.filingStatus];
  const line6Cents = gainsThresholds.zeroRate;
  const line7Cents = Math.min(taxableIncomeCents, line6Cents);
  const line8Cents = Math.min(line5Cents, line7Cents);
  const line9Cents = maxZero(line7Cents - line8Cents);
  const line10Cents = Math.min(taxableIncomeCents, line4Cents);
  const line11Cents = line9Cents;
  const line12Cents = maxZero(line10Cents - line11Cents);
  const line13Cents = gainsThresholds.fifteenRate;
  const line14Cents = Math.min(taxableIncomeCents, line13Cents);
  const line15Cents = line5Cents + line9Cents;
  const line16Cents = maxZero(line14Cents - line15Cents);
  const line17Cents = Math.min(line12Cents, line16Cents);
  const line18Cents = percentOf(line17Cents, 15, 100);
  const line19Cents = line9Cents + line17Cents;
  const line20Cents = maxZero(line10Cents - line19Cents);
  const line21Cents = percentOf(line20Cents, 20, 100);
  const line16FilingStatus = input.filingStatus === 'qualifying_surviving_spouse'
    ? 'married_jointly'
    : input.filingStatus;
  const line22Cents = calculateFederalForm1040Line16TaxCents(line5Cents, line16FilingStatus, annualRules.taxYear);
  const line24Cents = calculateFederalForm1040Line16TaxCents(taxableIncomeCents, line16FilingStatus, annualRules.taxYear);
  if (line22Cents === undefined || line24Cents === undefined) {
    return { blocker: 'The IRS Form 1040 tax-table or Tax Computation Worksheet amount required by the qualified-dividend worksheet is unavailable for this tax year.' };
  }
  const line23Cents = line18Cents + line21Cents + line22Cents;
  const line25Cents = Math.min(line23Cents, line24Cents);
  const authorityId = `irs.form-1040-instructions.${annualRules.taxYear}` as const;
  return {
    calculation: {
      taxCents: line25Cents,
      trace: deepFreeze({
        form: 'Qualified Dividends and Capital Gain Tax Worksheet (Form 1040 line 16)',
        taxYear: annualRules.taxYear,
        scope: 'explicit-form-1040-and-schedule-d-line-facts',
        status: 'calculated',
        authorityIds: (facts.scheduleDFiled
          ? [authorityId, `irs.schedule-d-instructions.${annualRules.taxYear}`]
          : [authorityId]) as FederalW2QualifiedDividendsCapitalGainWorksheetTrace['authorityIds'],
        lines: [
          { line: '1', amountCents: taxableIncomeCents },
          { line: '2', amountCents: qualifiedDividendCents },
          { line: '3', amountCents: worksheetCapitalGainCents },
          { line: '4', amountCents: line4Cents },
          { line: '5', amountCents: line5Cents },
          { line: '6', amountCents: line6Cents },
          { line: '7', amountCents: line7Cents },
          { line: '8', amountCents: line8Cents },
          { line: '9', amountCents: line9Cents },
          { line: '10', amountCents: line10Cents },
          { line: '11', amountCents: line11Cents },
          { line: '12', amountCents: line12Cents },
          { line: '13', amountCents: line13Cents },
          { line: '14', amountCents: line14Cents },
          { line: '15', amountCents: line15Cents },
          { line: '16', amountCents: line16Cents },
          { line: '17', amountCents: line17Cents },
          { line: '18', amountCents: line18Cents },
          { line: '19', amountCents: line19Cents },
          { line: '20', amountCents: line20Cents },
          { line: '21', amountCents: line21Cents },
          { line: '22', amountCents: line22Cents },
          { line: '23', amountCents: line23Cents },
          { line: '24', amountCents: line24Cents },
          { line: '25', amountCents: line25Cents },
        ] as const,
        limitations: [
          'Positive Schedule D line 18 or 19 is calculated by the separate Schedule D Tax Worksheet trace in this package.',
          'Form 2555, Form 8615, Schedule J, and other exceptional Form 1040 line 16 methods remain outside this W-2 worksheet slice.',
          'The worksheet trace computes from explicit reported form-line facts and does not establish source completeness or filing readiness.',
        ],
      }),
    },
  };
}

function isFederalW2Input(value: unknown): value is FederalW2AccuracyInput {
  return Boolean(value && typeof value === 'object' && Array.isArray((value as FederalW2AccuracyInput).w2Records));
}

function authorityIdsForRules(taxYear: SupportedFederalW2AccuracyTaxYear): readonly string[] {
  return [...new Set(federalW2RulesForTaxYear(taxYear).flatMap((entry) => entry.authorityIds))];
}

function lineTreatment(kind: W2CompensationKind): {
  readonly federal: boolean;
  readonly socialSecurity: boolean;
  readonly medicare: boolean;
  readonly tip: boolean;
  readonly qualifiedTip: boolean;
  readonly overtime: boolean;
} {
  switch (kind) {
    case 'traditional_401k_deferral':
      return { federal: false, socialSecurity: true, medicare: true, tip: false, qualifiedTip: false, overtime: false };
    case 'eligible_hsa_cafeteria_contribution':
    case 'employer_retirement_contribution':
    case 'dependent_care_excluded_benefit':
    case 'employer_health_insurance':
      return { federal: false, socialSecurity: false, medicare: false, tip: false, qualifiedTip: false, overtime: false };
    case 'qualified_tip':
      return { federal: true, socialSecurity: true, medicare: true, tip: true, qualifiedTip: true, overtime: false };
    case 'nonqualified_tip':
      return { federal: true, socialSecurity: true, medicare: true, tip: true, qualifiedTip: false, overtime: false };
    case 'ordinary_overtime':
    case 'qualified_overtime_wages':
      return { federal: true, socialSecurity: true, medicare: true, tip: false, qualifiedTip: false, overtime: true };
    default:
      return { federal: true, socialSecurity: true, medicare: true, tip: false, qualifiedTip: false, overtime: false };
  }
}

interface ClassifiedW2Record {
  readonly record: FederalW2Record;
  readonly socialSecurityWagesCents: number;
  readonly qualifiedTipIncomeCents: number;
  readonly grossOvertimeCents: number;
  readonly qualifiedOvertimeCents: number;
}

function validateAndClassifyRecord(
  record: FederalW2Record,
  annualRules: FederalW2AnnualRules,
  blockers: string[],
): ClassifiedW2Record | undefined {
  const moneyFields: readonly [keyof FederalW2Record, string][] = [
    ['box1FederalTaxableWagesCents', 'Form W-2 box 1'],
    ['box2FederalIncomeTaxWithheldCents', 'Form W-2 box 2'],
    ['box3SocialSecurityWagesCents', 'Form W-2 box 3'],
    ['box4SocialSecurityTaxWithheldCents', 'Form W-2 box 4'],
    ['box5MedicareWagesCents', 'Form W-2 box 5'],
    ['box6MedicareTaxWithheldCents', 'Form W-2 box 6'],
    ['box7SocialSecurityTipsCents', 'Form W-2 box 7'],
  ];
  for (const [field, label] of moneyFields) {
    if (!isCents(record[field])) blockers.push(`${record.id}: ${label} must be a non-negative safe integer cent amount.`);
  }
  if (!record.id || !record.employerId || !record.employmentRelationshipId) {
    blockers.push('Every Form W-2 must have an ID, employer ID, and employment relationship ID.');
  }
  if (record.reportingStatus === 'corrected_replacement' && !record.correctsW2Id) {
    blockers.push(`${record.id}: a corrected replacement must identify the original Form W-2 it replaces.`);
  }
  if (record.reportingStatus === 'original' && record.correctsW2Id) {
    blockers.push(`${record.id}: an original Form W-2 cannot identify another Form W-2 as replaced.`);
  }
  if (blockers.length > 0) return undefined;

  const socialSecurityWagesCents = record.box3SocialSecurityWagesCents + record.box7SocialSecurityTipsCents;
  if (socialSecurityWagesCents > annualRules.socialSecurityWageBaseCents) {
    blockers.push(`${record.id}: Form W-2 boxes 3 plus 7 exceed the ${annualRules.taxYear} Social Security wage base.`);
  }
  if (record.box5MedicareWagesCents < socialSecurityWagesCents) {
    blockers.push(`${record.id}: Form W-2 box 5 cannot be less than boxes 3 plus 7 in this non-RRTA scope.`);
  }
  const maximumRecordSocialSecurityWithheld = percentOf(socialSecurityWagesCents, SOCIAL_SECURITY_RATE.numerator, SOCIAL_SECURITY_RATE.denominator);
  if (record.box4SocialSecurityTaxWithheldCents > maximumRecordSocialSecurityWithheld) {
    blockers.push(`${record.id}: Form W-2 box 4 exceeds 6.2% of this employer's Social Security wages and tips; employer correction is required.`);
  }

  let qualifiedTipIncomeCents = 0;
  let grossOvertimeCents = 0;
  let qualifiedOvertimeCents = 0;
  if (record.compensationLines) {
    let derivedFederal = 0;
    let derivedSocialSecurityNonTip = 0;
    let derivedSocialSecurityTips = 0;
    let derivedMedicare = 0;
    for (const line of record.compensationLines) {
      if (!isCents(line.amountCents)) {
        blockers.push(`${record.id}: compensation line ${line.kind} must be a non-negative safe integer cent amount.`);
        continue;
      }
      const treatment = lineTreatment(line.kind);
      if (treatment.federal) derivedFederal += line.amountCents;
      if (treatment.socialSecurity) {
        if (treatment.tip) derivedSocialSecurityTips += line.amountCents;
        else derivedSocialSecurityNonTip += line.amountCents;
      }
      if (treatment.medicare) derivedMedicare += line.amountCents;
      if (treatment.qualifiedTip) {
        if (!annualRules.supportsSchedule1A) {
          blockers.push(`${record.id}: the qualified-tip deduction did not exist for tax year ${annualRules.taxYear}.`);
        }
        if (!line.tippedOccupationIsListed || !line.supportingStatementAvailable) {
          blockers.push(`${record.id}: a qualified-tip line requires an eligible tipped occupation and a supporting statement or payroll record.`);
        }
        qualifiedTipIncomeCents += line.amountCents;
      }
      if (treatment.overtime) {
        grossOvertimeCents += line.amountCents;
      }
      if (line.kind === 'qualified_overtime_wages') {
        if (!annualRules.supportsSchedule1A) {
          blockers.push(`${record.id}: the qualified-overtime deduction did not exist for tax year ${annualRules.taxYear}.`);
        }
        if (!isCents(line.qualifiedOvertimePremiumCents) || line.qualifiedOvertimePremiumCents > line.amountCents) {
          blockers.push(`${record.id}: qualified overtime premium must be a non-negative cent amount no greater than gross overtime compensation.`);
        } else if (!line.supportingStatementAvailable) {
          blockers.push(`${record.id}: qualified overtime requires a supporting statement or payroll record.`);
        } else {
          qualifiedOvertimeCents += line.qualifiedOvertimePremiumCents;
        }
      }
    }
    const derivedSocialSecurity = Math.min(
      annualRules.socialSecurityWageBaseCents,
      derivedSocialSecurityNonTip + derivedSocialSecurityTips,
    );
    if (derivedFederal !== record.box1FederalTaxableWagesCents) {
      blockers.push(`${record.id}: compensation ledger does not reconcile to Form W-2 box 1.`);
    }
    if (derivedSocialSecurityTips !== record.box7SocialSecurityTipsCents) {
      blockers.push(`${record.id}: compensation ledger does not reconcile to Form W-2 box 7.`);
    }
    if (derivedSocialSecurity !== socialSecurityWagesCents) {
      blockers.push(`${record.id}: compensation ledger does not reconcile to Form W-2 boxes 3 plus 7.`);
    }
    if (derivedMedicare !== record.box5MedicareWagesCents) {
      blockers.push(`${record.id}: compensation ledger does not reconcile to Form W-2 box 5.`);
    }
  }

  return {
    record,
    socialSecurityWagesCents,
    qualifiedTipIncomeCents,
    grossOvertimeCents,
    qualifiedOvertimeCents,
  };
}

function resolveActiveW2Records(records: readonly FederalW2Record[], blockers: string[]): readonly FederalW2Record[] {
  const byId = new Map<string, FederalW2Record>();
  const replacedIds = new Set<string>();
  const correctionTargets = new Set<string>();
  const sameEmploymentOriginals = new Set<string>();

  for (const record of records) {
    if (byId.has(record.id)) blockers.push(`Duplicate Form W-2 ID ${record.id}.`);
    byId.set(record.id, record);
  }
  for (const record of records) {
    if (record.reportingStatus !== 'corrected_replacement') continue;
    const original = record.correctsW2Id ? byId.get(record.correctsW2Id) : undefined;
    if (!original) {
      blockers.push(`${record.id}: the original Form W-2 ${record.correctsW2Id ?? '(missing)'} is not present.`);
      continue;
    }
    if (original.reportingStatus !== 'original') {
      blockers.push(`${record.id}: corrected replacements may replace only an original Form W-2 in this adapter.`);
    }
    if (original.employerId !== record.employerId || original.recipient !== record.recipient || original.employmentRelationshipId !== record.employmentRelationshipId) {
      blockers.push(`${record.id}: a Form W-2c replacement must retain employer, recipient, and employment relationship identity.`);
    }
    if (correctionTargets.has(original.id)) blockers.push(`${record.id}: more than one corrected Form W-2 replaces ${original.id}.`);
    correctionTargets.add(original.id);
    replacedIds.add(original.id);
  }

  for (const record of records) {
    if (record.reportingStatus !== 'original' || replacedIds.has(record.id)) continue;
    const key = `${record.recipient}|${record.employerId}|${record.employmentRelationshipId}`;
    if (sameEmploymentOriginals.has(key)) {
      blockers.push(`${record.id}: duplicate original W-2 reporting for the same employment relationship requires a corrected-form relationship; it cannot be added twice.`);
    }
    sameEmploymentOriginals.add(key);
  }

  return records.filter((record) => !replacedIds.has(record.id));
}

function filingStatusThreshold(
  filingStatus: FederalW2FilingStatus,
  individualCents: number,
  jointCents: number,
): number {
  return filingStatus === 'married_jointly' ? jointCents : individualCents;
}

interface Schedule1AMagiResolution {
  readonly line3Cents: number;
  readonly partILines: readonly FederalW2WorksheetLineTrace[];
  readonly hasNonzeroAddbacks: boolean;
}

function resolveSchedule1AMagiLine3(
  input: FederalW2AccuracyInput,
  adjustedGrossIncomeCents: number,
  requiredForDeduction: boolean,
  blockers: string[],
): Schedule1AMagiResolution | null {
  if (!requiredForDeduction || input.taxYear !== 2025 || input.filingStatus === 'married_separately') {
    if (input.schedule1AMagiAddbacks !== undefined && input.taxYear !== 2025) {
      const facts: unknown = input.schedule1AMagiAddbacks;
      const isExplicitZeroPackage = Boolean(facts)
        && typeof facts === 'object'
        && !Array.isArray(facts)
        && (facts as FederalW2Schedule1AMagiAddbacks).puertoRicoExcludedIncomeCents === 0
        && (facts as FederalW2Schedule1AMagiAddbacks).form2555Line45Cents === 0
        && (facts as FederalW2Schedule1AMagiAddbacks).form2555Line50Cents === 0
        && (facts as FederalW2Schedule1AMagiAddbacks).form4563Line15Cents === 0;
      if (!isExplicitZeroPackage) {
        blockers.push('Nonzero or malformed Schedule 1-A MAGI addbacks are supported only in the retained 2025 W-2 calculation slice.');
        return null;
      }
    }
    return { line3Cents: adjustedGrossIncomeCents, partILines: [], hasNonzeroAddbacks: false };
  }
  const rawFacts: unknown = input.schedule1AMagiAddbacks;
  if (!rawFacts || typeof rawFacts !== 'object' || Array.isArray(rawFacts)) {
    blockers.push('Positive 2025 Schedule 1-A deductions require explicit Part I lines 2a–2d, including source-confirmed zeros; omitted addbacks are not assumed to be zero.');
    return null;
  }
  const facts = rawFacts as FederalW2Schedule1AMagiAddbacks;
  const addbackRows = [
    ['2a', facts.puertoRicoExcludedIncomeCents],
    ['2b', facts.form2555Line45Cents],
    ['2c', facts.form2555Line50Cents],
    ['2d', facts.form4563Line15Cents],
  ] as const;
  if (!isCents(adjustedGrossIncomeCents) || adjustedGrossIncomeCents % 100 !== 0) {
    blockers.push('Schedule 1-A Part I line 1 Form 1040 AGI must be a non-negative whole-dollar cent amount.');
  }
  if (!addbackRows.every(([, amount]) => isCents(amount) && amount % 100 === 0)) {
    blockers.push('Schedule 1-A Part I lines 2a–2d must each be explicit non-negative whole-dollar cent amounts.');
    return null;
  }
  const line2eCents = checkedSumCents(addbackRows.map(([, amount]) => amount));
  const line3Cents = line2eCents === undefined
    ? undefined
    : checkedSumCents([adjustedGrossIncomeCents, line2eCents]);
  if (line2eCents === undefined || line3Cents === undefined) {
    blockers.push('Schedule 1-A Part I line 2e or line 3 exceeds safe integer cents.');
    return null;
  }
  const partILines: FederalW2WorksheetLineTrace[] = [
    { line: '1', amountCents: adjustedGrossIncomeCents },
    { line: '2a', amountCents: facts.puertoRicoExcludedIncomeCents },
    { line: '2b', amountCents: facts.form2555Line45Cents },
    { line: '2c', amountCents: facts.form2555Line50Cents },
    { line: '2d', amountCents: facts.form4563Line15Cents },
    { line: '2e', amountCents: line2eCents },
    { line: '3', amountCents: line3Cents },
  ];
  return {
    line3Cents,
    partILines,
    hasNonzeroAddbacks: line2eCents > 0,
  };
}

function calculateSchedule1APhaseoutDeduction(
  candidateCents: number,
  maximumCents: number,
  modifiedAdjustedGrossIncomeCents: number,
  partIMagiLines: readonly FederalW2WorksheetLineTrace[],
  filingStatus: FederalW2FilingStatus,
  blockers: string[],
  label: string,
  annualRules: FederalW2AnnualRules,
): Schedule1APhaseoutCalculation {
  if (candidateCents === 0) {
    return {
      status: 'not_applicable', candidateCents, cappedCandidateCents: 0,
      modifiedAdjustedGrossIncomeCents, partIMagiLines, thresholdCents: 0, excessCents: 0,
      phaseoutThousands: 0, reductionCents: 0, deductionCents: 0,
    };
  }
  if (filingStatus === 'married_separately') {
    return {
      status: 'ineligible', candidateCents, cappedCandidateCents: 0,
      modifiedAdjustedGrossIncomeCents, partIMagiLines: [], thresholdCents: 0, excessCents: 0,
      phaseoutThousands: 0, reductionCents: 0, deductionCents: 0,
    };
  }
  if (!annualRules.supportsSchedule1A) {
    blockers.push(`${label} is not yet approved for tax year ${annualRules.taxYear}.`);
    return {
      status: 'needs_review', candidateCents, cappedCandidateCents: 0,
      modifiedAdjustedGrossIncomeCents, partIMagiLines, thresholdCents: 0, excessCents: 0,
      phaseoutThousands: 0, reductionCents: 0, deductionCents: 0,
    };
  }
  assertWholeDollar(modifiedAdjustedGrossIncomeCents, `${label} modified adjusted gross income`, blockers);
  if (blockers.length > 0) {
    return {
      status: 'needs_review', candidateCents, cappedCandidateCents: 0,
      modifiedAdjustedGrossIncomeCents, partIMagiLines, thresholdCents: 0, excessCents: 0,
      phaseoutThousands: 0, reductionCents: 0, deductionCents: 0,
    };
  }
  const cap = Math.min(candidateCents, maximumCents);
  const threshold = filingStatusThreshold(filingStatus, 15_000_000, 30_000_000);
  const excessCents = maxZero(modifiedAdjustedGrossIncomeCents - threshold);
  const phaseoutThousands = Math.floor(excessCents / 100_000);
  const reductionCents = phaseoutThousands * 10_000;
  return {
    status: 'calculated', candidateCents, cappedCandidateCents: cap,
    modifiedAdjustedGrossIncomeCents, partIMagiLines, thresholdCents: threshold, excessCents,
    phaseoutThousands, reductionCents,
    deductionCents: maxZero(cap - reductionCents),
  };
}

function createSchedule1AQualifiedTipsEmployerRows(
  classifiedRecords: readonly ClassifiedW2Record[],
  form4137Assessment: FederalForm4137Calculation | undefined,
  form4137Facts: readonly FederalForm4137RecipientInput[] | undefined,
  blockers: string[],
): readonly FederalW2Schedule1AEmployerRowTrace[] {
  const rows = new Map<string, {
    recipient: W2Recipient;
    employerId: string;
    w2QualifiedTipsCents: number;
    form4137Line1ColumnCQualifiedTipsCents: number;
  }>();
  const keyFor = (recipient: W2Recipient, employerId: string) => `${recipient}:${employerId}`;
  const w2Box7ByEmployer = new Map<string, number>();

  for (const classified of classifiedRecords) {
    const { recipient, employerId } = classified.record;
    const key = keyFor(recipient, employerId);
    const previousBox7 = w2Box7ByEmployer.get(key) ?? 0;
    const nextBox7 = checkedSumCents([previousBox7, classified.record.box7SocialSecurityTipsCents]);
    if (nextBox7 === undefined) {
      blockers.push(`Combined Form W-2 box 7 tips are unsafe for ${recipient} employer ${employerId}.`);
    } else {
      w2Box7ByEmployer.set(key, nextBox7);
    }
    if (classified.qualifiedTipIncomeCents === 0) continue;

    const row = rows.get(key) ?? {
      recipient,
      employerId,
      w2QualifiedTipsCents: 0,
      form4137Line1ColumnCQualifiedTipsCents: 0,
    };
    const nextQualifiedTips = checkedSumCents([row.w2QualifiedTipsCents, classified.qualifiedTipIncomeCents]);
    if (nextQualifiedTips === undefined) {
      blockers.push(`Combined qualified Form W-2 tips are unsafe for ${recipient} employer ${employerId}.`);
    } else {
      row.w2QualifiedTipsCents = nextQualifiedTips;
    }
    rows.set(key, row);
  }

  if (form4137Assessment && form4137Facts) {
    for (const recipientFacts of form4137Facts) {
      const recipientCalculation = form4137Assessment.recipients.find(({ recipient }) => recipient === recipientFacts.recipient);
      for (const employerFacts of recipientFacts.employers) {
        const line1 = recipientCalculation?.employers.find(({ employerId }) => employerId === employerFacts.employerId);
        if (!line1) continue;
        const key = keyFor(recipientFacts.recipient, employerFacts.employerId);
        const w2QualifiedTipsCents = rows.get(key)?.w2QualifiedTipsCents ?? 0;
        const allocatedTipsCents = classifiedRecords
          .filter(({ record }) => record.recipient === recipientFacts.recipient && record.employerId === employerFacts.employerId)
          .map(({ record }) => record.box8AllocatedTipsCents ?? 0);
        const combinedAllocatedTipsCents = checkedSumCents(allocatedTipsCents);
        const isForm4137RowFiled = line1.unreportedTipsCents > 0 || (combinedAllocatedTipsCents ?? 0) > 0;
        if (!isForm4137RowFiled) continue;

        const qualifiedUnreportedTipsCents = employerFacts.qualifiedUnreportedTipsCents;
        const rowQualifiedTipsCents = checkedSumCents([w2QualifiedTipsCents, qualifiedUnreportedTipsCents]);
        if (rowQualifiedTipsCents === undefined) {
          blockers.push(`Combined qualified tips on Form 4137 line 1(c) are unsafe for ${recipientFacts.recipient} employer ${employerFacts.employerId}.`);
          continue;
        }
        if (rowQualifiedTipsCents > 0) {
          if (employerFacts.tipsReportedFromPriorYearDecemberByDeadlineCents > 0
            || employerFacts.tipsReportedTimelyByFollowingTaxYearDeadlineCents > 0) {
            blockers.push(`Qualified tips for ${recipientFacts.recipient} employer ${employerFacts.employerId} with cross-year Form 4137 reporting require a separate Schedule 1-A year-allocation review.`);
          }
          if (line1.tipsReportedToEmployerCents !== (w2Box7ByEmployer.get(key) ?? 0)) {
            blockers.push(`Qualified tips for ${recipientFacts.recipient} employer ${employerFacts.employerId} require Form 4137 reported tips to reconcile to active Form W-2 box 7; Form 4070 or separate-statement alternatives are outside this slice.`);
          }
        }

        const row = rows.get(key) ?? {
          recipient: recipientFacts.recipient,
          employerId: employerFacts.employerId,
          w2QualifiedTipsCents: 0,
          form4137Line1ColumnCQualifiedTipsCents: 0,
        };
        const nextForm4137Tips = checkedSumCents([
          row.form4137Line1ColumnCQualifiedTipsCents,
          rowQualifiedTipsCents,
        ]);
        if (nextForm4137Tips === undefined) {
          blockers.push(`Combined qualified Form 4137 line 1(c) tips are unsafe for ${recipientFacts.recipient} employer ${employerFacts.employerId}.`);
        } else {
          row.form4137Line1ColumnCQualifiedTipsCents = nextForm4137Tips;
        }
        rows.set(key, row);
      }
    }
  }

  return [...rows.values()]
    .map((row) => ({
      ...row,
      worksheetQualifiedTipsCents: Math.max(
        row.w2QualifiedTipsCents,
        row.form4137Line1ColumnCQualifiedTipsCents,
      ),
    }))
    .filter((row) => row.worksheetQualifiedTipsCents > 0)
    .sort((left, right) => left.recipient.localeCompare(right.recipient) || left.employerId.localeCompare(right.employerId));
}

function createSchedule1AQualifiedOvertimeWorksheetTrace(
  calculation: Schedule1APhaseoutCalculation,
): FederalW2Schedule1AWorksheetTrace {
  const base = {
    form: 'Schedule 1-A (Form 1040)' as const,
    part: 'III' as const,
    taxYear: 2025 as const,
    scope: 'w2-qualified-overtime-slice' as const,
    authorityIds: [
      'irs.schedule-1-a.additional-deductions.2025',
      'irs.notice.2025-69',
    ] as const,
    limitations: [
      'This trace covers only qualified overtime represented by the supplied Form W-2 records.',
      'It does not reconcile qualified overtime reported on Form 1099-NEC or Form 1099-MISC, the full Schedule 1-A, or the complete Form 1040 return.',
      'Values are retained in integer cents; form-level whole-dollar presentation is not performed here.',
      'Schedule 1-A Part I line 3 uses Form 1040 line 11b plus the explicit Puerto Rico, Form 2555, and Form 4563 addbacks when supplied.',
    ],
    ...(calculation.partIMagiLines.length > 0 ? { partIMagiLines: calculation.partIMagiLines } : {}),
  };

  if (calculation.status === 'not_applicable') {
    return {
      ...base,
      status: 'not_applicable',
      lines: [],
      reason: 'No qualified overtime premium was present in the W-2 inputs.',
    };
  }

  if (calculation.status === 'ineligible') {
    return {
      ...base,
      status: 'ineligible',
      lines: [],
      reason: 'The taxpayer uses married filing separately; the qualified-overtime deduction is unavailable for this filing status.',
    };
  }

  if (calculation.status === 'needs_review') {
    return {
      ...base,
      status: 'needs_review',
      lines: [],
      reason: 'Schedule 1-A Part I MAGI facts are incomplete or invalid; no overtime phaseout amount is calculated.',
    };
  }

  if (calculation.status !== 'calculated') {
    return {
      ...base,
      status: 'not_applicable',
      lines: [],
      reason: 'Schedule 1-A is not supported for this tax year; calculation remains blocked.',
    };
  }

  return {
    ...base,
    status: 'calculated',
    lines: [
      { line: '14a', amountCents: calculation.candidateCents },
      { line: '14b', amountCents: 0, note: 'W-2 adapter scope only; non-W-2 compensation is not included.' },
      { line: '14c', amountCents: calculation.candidateCents, note: 'W-2-only subtotal; not a complete return line when non-W-2 qualified overtime exists.' },
      { line: '15', amountCents: calculation.cappedCandidateCents },
      { line: '16', amountCents: calculation.modifiedAdjustedGrossIncomeCents },
      { line: '17', amountCents: calculation.thresholdCents },
      { line: '18', amountCents: calculation.excessCents },
      { line: '19', wholeThousands: calculation.phaseoutThousands },
      { line: '20', amountCents: calculation.reductionCents },
      { line: '21', amountCents: calculation.deductionCents },
    ],
  };
}

function createSchedule1AQualifiedTipsWorksheetTrace(
  calculation: Schedule1APhaseoutCalculation,
  employerRows: readonly FederalW2Schedule1AEmployerRowTrace[],
): FederalW2Schedule1AWorksheetTrace {
  const multipleEmployerRows = employerRows.length > 1;
  const w2QualifiedTipsCents = checkedSumCents(employerRows.map(({ w2QualifiedTipsCents }) => w2QualifiedTipsCents)) ?? 0;
  const form4137Line1ColumnCQualifiedTipsCents = checkedSumCents(employerRows.map(({ form4137Line1ColumnCQualifiedTipsCents }) => form4137Line1ColumnCQualifiedTipsCents)) ?? 0;
  const base = {
    form: 'Schedule 1-A (Form 1040)' as const,
    part: 'II' as const,
    taxYear: 2025 as const,
    scope: 'w2-and-form4137-qualified-tips-slice' as const,
    authorityIds: [
      'irs.schedule-1-a.additional-deductions.2025',
      'irs.notice.2025-69',
      'irs.form-4137.2025',
      'irs.form-1040-instructions.2025',
      'irs.treasury-reg.1.224-1.final.2026',
    ] as const,
    limitations: [
      'This trace covers qualified employee tips represented by the supplied Form W-2 compensation ledger and employer-specific Form 4137 facts only.',
      'Qualified tips reported on Forms 1099-NEC, 1099-MISC, or 1099-K remain outside this W-2 calculation.',
      'The complete Schedule 1-A and Form 1040 are not reconciled here; values remain in cents until form-level rounding.',
      'When more than one employer provided qualified tips, line 4c uses the 2025 IRS qualified-tips-from-more-than-one-employer worksheet; employer keys are internal IDs and are not independently matched to employer EINs in this calculation.',
      'Multi-employer worksheet support is limited to reconciled W-2 tips without a filed Form 4137 row; multi-employer Form 4137 combinations remain needs_review.',
      'Schedule 1-A Part I line 3 uses Form 1040 line 11b plus the explicit Puerto Rico, Form 2555, and Form 4563 addbacks when supplied.',
    ],
    ...(calculation.partIMagiLines.length > 0 ? { partIMagiLines: calculation.partIMagiLines } : {}),
  };

  if (calculation.status === 'not_applicable') {
    return {
      ...base,
      status: 'not_applicable',
      lines: [],
      reason: 'No qualified tips were present in the W-2 inputs.',
    };
  }

  if (calculation.status === 'ineligible') {
    return {
      ...base,
      status: 'ineligible',
      lines: [],
      reason: 'The taxpayer uses married filing separately; the qualified-tip deduction is unavailable for this filing status.',
    };
  }

  if (calculation.status === 'needs_review') {
    return {
      ...base,
      status: 'needs_review',
      lines: [],
      reason: 'Schedule 1-A Part I MAGI facts are incomplete or invalid; no tip phaseout amount is calculated.',
    };
  }

  if (calculation.status !== 'calculated') {
    return {
      ...base,
      status: 'not_applicable',
      lines: [],
      reason: 'Schedule 1-A is not supported for this tax year; calculation remains blocked.',
    };
  }

  return {
    ...base,
    status: 'calculated',
    lines: [
      { line: '4a', amountCents: multipleEmployerRows ? 0 : w2QualifiedTipsCents },
      { line: '4b', amountCents: multipleEmployerRows ? 0 : form4137Line1ColumnCQualifiedTipsCents },
      { line: '4c', amountCents: calculation.candidateCents, note: multipleEmployerRows ? 'Total from the qualified-tips-from-more-than-one-employer worksheet.' : 'Larger of the qualified W-2 amount and qualified Form 4137 line 1(c) amount for the single-employer slice.' },
      { line: '5', amountCents: 0, note: 'Qualified tips reported as business income are outside this W-2 adapter.' },
      { line: '6', amountCents: calculation.candidateCents, note: 'W-2 and Form 4137 qualified-tip subtotal.' },
      { line: '7', amountCents: calculation.cappedCandidateCents },
      { line: '8', amountCents: calculation.modifiedAdjustedGrossIncomeCents },
      { line: '9', amountCents: calculation.thresholdCents },
      { line: '10', amountCents: calculation.excessCents },
      { line: '11', wholeThousands: calculation.phaseoutThousands },
      { line: '12', amountCents: calculation.reductionCents },
      { line: '13', amountCents: calculation.deductionCents },
    ],
    ...(employerRows.length > 0 ? { employerRows } : {}),
  };
}

const SCHEDULE_1A_2026_DRAFT_TIP_AUTHORITIES = [
  'irs.schedule-1-a.additional-deductions.2026-draft',
  'irs.form-1040.2026-draft',
  'irs.w2-w3-instructions.2026',
  'irs.form-4137.2026-draft',
  'irs.treasury-reg.1.224-1.final.2026',
  'irs.tipped-occupations.list.2026',
] as const;

/**
 * Replays Schedule 1-A 2026 draft Part II arithmetic from employer-specific
 * amounts whose source and eligibility reviews have already been revalidated.
 * The returned values are candidate worksheet lines only; 2026 remains draft.
 */
export function calculateFederalW2Schedule1A2026DraftTipCandidate(
  input: FederalW2Schedule1A2026DraftTipCandidateInput,
): FederalW2Schedule1A2026DraftTipCandidateTrace {
  const emptyCandidate = (blockers: readonly string[]): FederalW2Schedule1A2026DraftTipCandidateTrace => deepFreeze({
    form: 'Schedule 1-A (Form 1040)', part: 'II', taxYear: 2026,
    scope: 'independently-reviewed-employer-rows-candidate-only', status: 'needs_review',
    authorityIds: SCHEDULE_1A_2026_DRAFT_TIP_AUTHORITIES,
    employerRows: [], candidateLines: [], blockers: [...new Set(blockers)],
    limitations: [
      'No candidate worksheet values are returned when source, eligibility, business-tip, or form-shape facts are incomplete.',
      'A valid candidate replay remains provisional because the 2026 Form 1040 package and Schedule 1-A are early-release drafts.',
    ],
  });
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return emptyCandidate(['A structured 2026 Schedule 1-A candidate input is required.']);
  }
  const blockers: string[] = [];
  const validFilingStatuses: readonly FederalW2FilingStatus[] = [
    'single', 'married_jointly', 'married_separately', 'head_of_household', 'qualifying_surviving_spouse',
  ];
  if (!validFilingStatuses.includes(input.filingStatus)) {
    blockers.push('A supported 2026 Form 1040 filing status is required before Schedule 1-A worksheet lines can be replayed.');
  }
  const validReviewBinding = (value: unknown): value is string => typeof value === 'string'
    && value.trim().length > 0
    && value.length <= 200
    && !/[\u0000-\u001f\u007f]/.test(value);
  const magiPartIValue: unknown = input.schedule1AMagiPartI;
  const magiPartI = magiPartIValue && typeof magiPartIValue === 'object' && !Array.isArray(magiPartIValue)
    ? magiPartIValue as FederalW2Schedule1A2026DraftTipCandidateInput['schedule1AMagiPartI']
    : null;
  let schedule1AMagiLine3Cents: number | null = null;
  let schedule1AMagiPartILines: FederalW2Schedule1A2026DraftCandidateLineTrace[] = [];
  if (!magiPartI) {
    blockers.push('A structured Schedule 1-A Part I MAGI source package is required.');
  } else {
    const magiComponents = [
      ['1', magiPartI.form1040Line11bCents],
      ['2a', magiPartI.puertoRicoExcludedIncomeCents],
      ['2b', magiPartI.form2555Line45Cents],
      ['2c', magiPartI.form2555Line50Cents],
      ['2d', magiPartI.form4563Line15Cents],
    ] as const;
    const validMagiComponents = magiComponents.every(([, value]) => isCents(value) && value % 100 === 0);
    if (!validMagiComponents) {
      blockers.push('Schedule 1-A Part I lines 1 and 2a–2d must be source-reconciled, non-negative, whole-dollar cent amounts.');
    }
    if (!validReviewBinding(magiPartI.reviewId)) {
      blockers.push('An independently revalidated Schedule 1-A Part I source-review binding is required.');
    }
    if (validMagiComponents) {
      const line2eCents = checkedSumCents(magiComponents.slice(1).map(([, value]) => value));
      const line3Cents = line2eCents === undefined
        ? undefined
        : checkedSumCents([magiPartI.form1040Line11bCents, line2eCents]);
      if (line2eCents === undefined || line3Cents === undefined) {
        blockers.push('Schedule 1-A Part I MAGI total exceeds safe integer cents.');
      } else {
        schedule1AMagiLine3Cents = line3Cents;
        schedule1AMagiPartILines = [
          { line: '1', amountCents: magiPartI.form1040Line11bCents },
          { line: '2a', amountCents: magiPartI.puertoRicoExcludedIncomeCents },
          { line: '2b', amountCents: magiPartI.form2555Line45Cents },
          { line: '2c', amountCents: magiPartI.form2555Line50Cents },
          { line: '2d', amountCents: magiPartI.form4563Line15Cents },
          { line: '2e', amountCents: line2eCents },
          { line: '3', amountCents: line3Cents },
        ];
      }
    }
  }
  if (!isCents(input.qualifiedBusinessTipsCents)) {
    blockers.push('Qualified business tips must be explicitly reconciled, including zero, before the draft employee-tip candidate can be replayed.');
  } else if (input.qualifiedBusinessTipsCents > 0) {
    blockers.push('Qualified business-tip rows are outside this W-2/Form 4137 candidate and must be included before Schedule 1-A line 8 can be completed.');
  }
  const employerRows: readonly unknown[] = Array.isArray(input.employerRows) ? input.employerRows : [];
  if (!Array.isArray(input.employerRows) || employerRows.length === 0) {
    blockers.push('At least one independently reviewed W-2/Form 4137 employer row is required.');
  } else if (employerRows.length > 5) {
    blockers.push('Draft Schedule 1-A Part II has five employee-employer rows; excess rows need a source-attached review.');
  }
  if (!validReviewBinding(input.businessTipReviewId)) {
    blockers.push('An independently revalidated business-tip review binding, including an explicit zero, is required.');
  }
  const seen = new Set<string>();
  const seenEmployerEins = new Set<string>();
  for (const candidate of employerRows) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      blockers.push('Each Schedule 1-A employer row must be a structured, source-bound record.');
      continue;
    }
    const row = candidate as FederalW2Schedule1A2026DraftReviewedEmployerInput;
    const recipientValid = row.recipient === 'primary' || row.recipient === 'spouse';
    const employerIdValid = typeof row.employerId === 'string'
      && row.employerId.trim().length > 0
      && row.employerId.length <= 200
      && !/[\u0000-\u001f\u007f]/.test(row.employerId);
    const employerNameValid = typeof row.employerName === 'string'
      && row.employerName.trim().length > 0
      && row.employerName.trim().length <= 200
      && !/[\u0000-\u001f\u007f]/.test(row.employerName);
    const employerEinValid = typeof row.employerEin === 'string' && /^\d{9}$/.test(row.employerEin);
    if (!recipientValid) {
      blockers.push('Each Schedule 1-A employer row must identify the taxpayer or spouse recipient.');
    }
    if (recipientValid && row.recipient === 'spouse' && input.filingStatus !== 'married_jointly') {
      blockers.push('A spouse employer row is permitted only on a married-filing-jointly return.');
    }
    const key = recipientValid && employerIdValid
      ? `${row.recipient}:${row.employerId.trim().toLowerCase()}`
      : null;
    if (!employerIdValid || (key !== null && seen.has(key))) {
      blockers.push('Draft Schedule 1-A employer rows require unique, source-bound employer keys.');
    }
    if (key !== null) seen.add(key);
    if (!employerNameValid) {
      blockers.push(`Draft Schedule 1-A employer ${employerIdValid ? row.employerId : 'the unresolved employer'} requires the W-2 box c name.`);
    }
    if (!employerEinValid) {
      blockers.push(`Draft Schedule 1-A employer ${employerIdValid ? row.employerId : 'the unresolved employer'} requires a source-reviewed nine-digit W-2 box b EIN.`);
    } else if (seenEmployerEins.has(row.employerEin)) {
      blockers.push(`Draft Schedule 1-A employer EIN ${row.employerEin} appears more than once; its employer rows must be reconciled before replay.`);
    } else {
      seenEmployerEins.add(row.employerEin);
    }
    if (!isCents(row.w2Box12CodeTpReportedTipsCents)
      || !isCents(row.qualifiedTipsIncludedInW2Box12CodeTpCents)
      || row.qualifiedTipsIncludedInW2Box12CodeTpCents > row.w2Box12CodeTpReportedTipsCents) {
      blockers.push(`W-2 code TP qualified tips must be valid and no greater than reported code TP tips for ${employerIdValid ? row.employerId : 'the unresolved employer'}.`);
    }
    if (!isCents(row.form4137Line1ColumnCReportedTipsCents)
      || !isCents(row.qualifiedTipsIncludedInForm4137Line1ColumnCCents)
      || row.qualifiedTipsIncludedInForm4137Line1ColumnCCents > row.form4137Line1ColumnCReportedTipsCents) {
      blockers.push(`Form 4137 line 1(c) qualified tips must be valid and no greater than the source-reconciled line 1(c) amount for ${employerIdValid ? row.employerId : 'the unresolved employer'}.`);
    }
    if (!validReviewBinding(row.sourceReviewId) || !validReviewBinding(row.eligibilityReviewId)) {
      blockers.push(`Source and eligibility review bindings are required for draft Schedule 1-A employer ${employerIdValid ? row.employerId : 'the unresolved employer'}.`);
    }
  }
  if (blockers.length > 0 || schedule1AMagiLine3Cents === null) {
    return emptyCandidate(blockers.length > 0
      ? blockers
      : ['Schedule 1-A Part I line 3 MAGI could not be calculated.']);
  }

  const sortedRows = [...input.employerRows].sort((left, right) =>
    left.recipient.localeCompare(right.recipient) || left.employerId.localeCompare(right.employerId),
  );
  const worksheetRows = sortedRows.map((row) => ({
    recipient: row.recipient,
    employerId: row.employerId,
    employerName: row.employerName,
    employerEin: row.employerEin,
    qualifiedW2TipsCents: row.qualifiedTipsIncludedInW2Box12CodeTpCents,
    qualifiedForm4137Line1ColumnCTipsCents: row.qualifiedTipsIncludedInForm4137Line1ColumnCCents,
    worksheetCandidateCents: Math.max(
      row.qualifiedTipsIncludedInW2Box12CodeTpCents,
      row.qualifiedTipsIncludedInForm4137Line1ColumnCCents,
    ),
  }));
  const line5 = checkedSumCents(worksheetRows.map(({ worksheetCandidateCents }) => worksheetCandidateCents));
  if (line5 === undefined) {
    return emptyCandidate(['Combined qualified employee tips exceed safe integer cents.']);
  }
  const totalQualifiedTipsCents = line5 ?? 0;
  const cap = Math.min(totalQualifiedTipsCents, 2_500_000);
  const threshold = input.filingStatus === 'married_jointly' ? 30_000_000 : 15_000_000;
  const excess = Math.max(0, schedule1AMagiLine3Cents - threshold);
  const wholeThousands = Math.floor(excess / 100_000);
  const reduction = wholeThousands * 10_000;
  const deductionCandidate = input.filingStatus === 'married_separately' ? 0 : Math.max(0, cap - reduction);
  const employerLineNames = ['4a', '4b', '4c', '4d', '4e'] as const;
  const candidateLines: FederalW2Schedule1A2026DraftCandidateLineTrace[] = [
    ...schedule1AMagiPartILines,
    ...worksheetRows.map((row, index) => ({
      line: employerLineNames[index] ?? '4e',
      amountCents: row.worksheetCandidateCents,
      note: 'Candidate amount is the greater of the independently reviewed W-2 code TP and qualified Form 4137 line 1(c) amounts for this employer.',
    })),
    { line: '5', amountCents: totalQualifiedTipsCents },
    { line: '7', amountCents: 0, note: 'Explicitly reviewed zero; qualified business-tip worksheets are not included in this candidate.' },
    { line: '8', amountCents: totalQualifiedTipsCents },
    { line: '9', amountCents: cap },
    { line: '10', amountCents: schedule1AMagiLine3Cents },
    { line: '11', amountCents: threshold },
    { line: '12', amountCents: excess },
    { line: '13', wholeThousands },
    { line: '14', amountCents: reduction },
    { line: '15', amountCents: deductionCandidate },
  ];
  return deepFreeze({
    form: 'Schedule 1-A (Form 1040)', part: 'II', taxYear: 2026,
    scope: 'independently-reviewed-employer-rows-candidate-only', status: 'needs_review',
    authorityIds: SCHEDULE_1A_2026_DRAFT_TIP_AUTHORITIES,
    employerRows: worksheetRows,
    candidateLines,
    blockers: [
      'These lines are a draft candidate trace only; no line enters the 2026 W-2 tax, refund, or balance calculation.',
      ...(input.filingStatus === 'married_separately'
        ? ['The draft deduction is unavailable to a married-filing-separately taxpayer; candidate line 15 is zero.']
        : []),
    ],
    limitations: [
      'The caller must load and revalidate the source-comparison and eligibility-adjudication records bound to each review ID; this pure function does not authorize those IDs.',
      'The caller-side eligibility review must verify the tip recipient SSN requirement, joint-return condition for married taxpayers, employer identity/EIN, occupation, voluntary/customer-paid tips, and all final-regulation exclusions.',
      'The source must reconcile W-2 code TP, Form 4137 line 1(c), and every Part I MAGI component to their current underlying source forms.',
      'The qualified business-tip amount must be reviewed as zero; positive business tips require the full Schedule 1-A Part II business worksheet.',
      'The 2026 Form 1040 package and Schedule 1-A are early-release drafts; this trace cannot authorize filing or active-return calculation.',
    ],
  });
}

function create2026Schedule1ATipInputReviewTrace(
  w2Records: readonly FederalW2Record[],
  form4137Facts: readonly FederalForm4137RecipientInput[] | undefined,
  form4137Assessment?: FederalForm4137Calculation,
): FederalW2Schedule1A2026DraftInputReviewTrace {
  type MutableSourceRow = {
    recipient: W2Recipient;
    employerId: string;
    w2Box12CodeTpReportedTipsCents: number | null;
    box14bOccupationCodes: readonly string[] | null;
    form4137Line1ColumnCReportedTipsCents: number | null;
    taxpayerReportedQualifiedUnreportedTipsCents: number | null;
  };
  const rows = new Map<string, MutableSourceRow>();
  const w2CodeTpSeen = new Set<string>();
  const w2CodeTpUnresolved = new Set<string>();
  const occupationCodesSeen = new Set<string>();
  const occupationCodesUnresolved = new Set<string>();
  const keyFor = (recipient: W2Recipient, employerId: string) => `${recipient}:${employerId}`;
  const ensureRow = (recipient: W2Recipient, employerId: string): MutableSourceRow => {
    const key = keyFor(recipient, employerId);
    const existing = rows.get(key);
    if (existing) return existing;
    const row: MutableSourceRow = {
      recipient,
      employerId,
      w2Box12CodeTpReportedTipsCents: null,
      box14bOccupationCodes: null,
      form4137Line1ColumnCReportedTipsCents: null,
      taxpayerReportedQualifiedUnreportedTipsCents: null,
    };
    rows.set(key, row);
    return row;
  };
  for (const record of w2Records) {
    const row = ensureRow(record.recipient, record.employerId);
    const current = isCents(record.box12CodeTpTipsCents) ? record.box12CodeTpTipsCents : null;
    const key = keyFor(record.recipient, record.employerId);
    if (current === null) {
      w2CodeTpUnresolved.add(key);
      row.w2Box12CodeTpReportedTipsCents = null;
    } else if (w2CodeTpUnresolved.has(key)) {
      row.w2Box12CodeTpReportedTipsCents = null;
    } else if (w2CodeTpSeen.has(key)) {
      row.w2Box12CodeTpReportedTipsCents = checkedSumCents([
        row.w2Box12CodeTpReportedTipsCents ?? 0,
        current,
      ]) ?? null;
      if (row.w2Box12CodeTpReportedTipsCents === null) w2CodeTpUnresolved.add(key);
    } else {
      row.w2Box12CodeTpReportedTipsCents = current;
    }
    w2CodeTpSeen.add(key);
    const codes = record.box14bTippedOccupationCodes;
    if (!Array.isArray(codes) || !isValidTippedOccupationCodes(codes)) {
      occupationCodesUnresolved.add(key);
      row.box14bOccupationCodes = null;
    } else if (occupationCodesUnresolved.has(key)) {
      row.box14bOccupationCodes = null;
    } else if (occupationCodesSeen.has(key)) {
      row.box14bOccupationCodes = [...new Set([...(row.box14bOccupationCodes ?? []), ...codes])].sort();
    } else {
      row.box14bOccupationCodes = [...codes].sort();
    }
    occupationCodesSeen.add(key);
  }
  for (const recipient of form4137Facts ?? []) {
    for (const employer of recipient.employers) {
      const row = ensureRow(recipient.recipient, employer.employerId);
      row.taxpayerReportedQualifiedUnreportedTipsCents =
        row.taxpayerReportedQualifiedUnreportedTipsCents === null
          ? employer.qualifiedUnreportedTipsCents
          : checkedSumCents([row.taxpayerReportedQualifiedUnreportedTipsCents, employer.qualifiedUnreportedTipsCents]) ?? null;
    }
  }
  for (const recipient of form4137Assessment?.recipients ?? []) {
    for (const employer of recipient.employers) {
      ensureRow(recipient.recipient, employer.employerId).form4137Line1ColumnCReportedTipsCents = employer.totalTipsReceivedCents;
    }
  }
  return deepFreeze({
    form: 'Schedule 1-A (Form 1040)',
    part: 'II',
    taxYear: 2026,
    scope: 'source-reported-tip-input-review-only',
    status: 'needs_review',
    authorityIds: SCHEDULE_1A_2026_DRAFT_TIP_AUTHORITIES,
    lines: [],
    sourceRows: [...rows.values()].sort((left, right) =>
      left.recipient.localeCompare(right.recipient) || left.employerId.localeCompare(right.employerId),
    ),
    candidateLines: [],
    blockers: [
      'No current independent eligibility adjudication establishes the qualified amount included in W-2 box 12 code TP or Form 4137 line 1(c).',
      'The reported employer keys are internal IDs and are not yet reconciled to the employer names and EINs required by the draft worksheet.',
    ],
    limitations: [
      'Taxpayer source amounts and box 14b occupation codes are preserved for review; source comparison alone does not establish qualified-tip treatment.',
      'The draft worksheet cap, MAGI phaseout, Form 4137 comparison, business-tip rows, whole-dollar form presentation, and complete Form 1040 reconciliation are not calculated in this input-review trace.',
      'This 2026 draft-form trace is provisional and cannot authorize filing or feed tax, refund, or balance outputs.',
    ],
  });
}

function createForm8959WorksheetTrace(
  input: FederalW2AccuracyInput,
  outputs: FederalW2AccuracyOutputs,
  annualRules: FederalW2AnnualRules,
): FederalW2Form8959WorksheetTrace {
  const thresholdCents = annualRules.additionalMedicareThresholdCents[input.filingStatus];
  const line1Cents = outputs.medicareWagesCents;
  const line2Cents = outputs.form4137MedicareTipsCents;
  const line3Cents = outputs.form8919WagesCents;
  const line4Cents = line1Cents + line2Cents + line3Cents;
  const line6Cents = maxZero(line4Cents - thresholdCents);
  const line7Cents = percentOf(line6Cents, ADDITIONAL_MEDICARE_RATE.numerator, ADDITIONAL_MEDICARE_RATE.denominator);
  const line8Cents = outputs.selfEmploymentNetEarningsCents;
  const line11Cents = maxZero(thresholdCents - line4Cents);
  const line12Cents = maxZero(line8Cents - line11Cents);
  const line13Cents = percentOf(line12Cents, ADDITIONAL_MEDICARE_RATE.numerator, ADDITIONAL_MEDICARE_RATE.denominator);
  const line14Cents = outputs.rrtaCompensationCents;
  const line16Cents = maxZero(line14Cents - thresholdCents);
  const line17Cents = outputs.rrtaAdditionalMedicareTaxCents;
  const line18Cents = line7Cents + line13Cents + line17Cents;
  const line19Cents = outputs.medicareTaxWithheldCents;
  // Form 8959 Part V reconciles Form W-2 box 5 wages only. Form 4137 line 6
  // tips have no W-2 box 6 withholding; regular Medicare tax is computed on
  // Form 4137 line 12.
  const line20Cents = line1Cents;
  const line21Cents = percentOf(line20Cents, MEDICARE_RATE.numerator, MEDICARE_RATE.denominator);
  const line22Cents = maxZero(line19Cents - line21Cents);
  const line23Cents = outputs.rrtaAdditionalMedicareTaxWithheldCents;
  const line24Cents = line22Cents + line23Cents;
  const authorityIds = annualRules.taxYear === 2024
    ? ['irs.form-8959.2024', 'irs.form-8959-instructions.2024'] as const
    : annualRules.taxYear === 2025
      ? ['irs.form-8959.2025', 'irs.form-8959-instructions.2025'] as const
      : ['irs.form-8959.2026-draft', 'irs.form-8959-instructions.2026-draft'] as const;

  return {
    form: 'Form 8959',
    taxYear: annualRules.taxYear,
    scope: 'w2-form4137-form8919-and-modeled-schedule-se-slice',
    status: annualRules.taxYear === 2026 ? 'needs_review' : 'calculated',
    authorityIds,
    lines: [
      { line: '1', amountCents: line1Cents },
      { line: '2', amountCents: line2Cents },
      { line: '3', amountCents: line3Cents, note: 'Form 8919 line 6; spouses are combined only on a joint return.' },
      { line: '4', amountCents: line4Cents },
      { line: '5', amountCents: thresholdCents },
      { line: '6', amountCents: line6Cents },
      { line: '7', amountCents: line7Cents },
      { line: '8', amountCents: line8Cents, note: 'Modeled Schedule SE line 6 amount; nonfarm/farm input support remains limited.' },
      { line: '9', amountCents: thresholdCents },
      { line: '10', amountCents: line4Cents },
      { line: '11', amountCents: line11Cents },
      { line: '12', amountCents: line12Cents },
      { line: '13', amountCents: line13Cents },
      { line: '14', amountCents: line14Cents, note: 'Sum of railroad RRTA compensation and tips reported in Form W-2 box 14 for the taxpayer and spouse, if filing jointly.' },
      { line: '15', amountCents: thresholdCents },
      { line: '16', amountCents: line16Cents },
      { line: '17', amountCents: line17Cents },
      { line: '18', amountCents: line18Cents, note: `Also reported on ${annualRules.taxYear} Schedule 2 line 11.` },
      { line: '19', amountCents: line19Cents },
      { line: '20', amountCents: line20Cents },
      { line: '21', amountCents: line21Cents },
      { line: '22', amountCents: line22Cents },
      { line: '23', amountCents: line23Cents, note: 'Sum of Additional Medicare Tax withholding reported in Form W-2 box 14 for RRTA compensation.' },
      { line: '24', amountCents: line24Cents },
    ],
    limitations: [
      'Form 8919 reason codes and wages are taxpayer claims; worker status and supporting IRS correspondence or Form SS-8 are not independently determined or verified.',
      'Employee-representative Form CT-2 amounts are outside this calculation input contract.',
      'Schedule SE income is limited to the modeled Schedule C path; the trace does not establish complete Schedule SE or return reconciliation.',
      'Values are retained in integer cents; form-level whole-dollar presentation is not performed here.',
      ...(annualRules.taxYear === 2026 ? ['The 2026 Form 8959 and instructions are retained as early-release IRS drafts; these line amounts are provisional and require review before any filing use. RRTA lines remain outside scope.'] : []),
    ],
  };
}

function createForm8919WorksheetTrace(
  calculation: FederalForm8919Calculation['recipients'][number],
): FederalW2Form8919WorksheetTrace | undefined {
  if (!calculation.worksheet) return undefined;
  const authorityIds = calculation.worksheet.taxYear === 2024
    ? ['irs.form-8919.2024', 'irs.form-8959.2024', 'irs.form-1040-instructions.2024', 'irs.schedule-se-form.2024'] as const
    : calculation.worksheet.taxYear === 2025
      ? ['irs.form-8919.2025', 'irs.form-8959.2025', 'irs.form-1040-instructions.2025', 'irs.schedule-se-form.2025'] as const
      : ['irs.form-8919.2026-draft', 'irs.form-8959.2026-draft', 'irs.form-1040.2026-draft', 'irs.schedule-se-form.2026-draft'] as const;
  return {
    ...calculation.worksheet,
    authorityIds,
  };
}

function createForm4137WorksheetTrace(
  calculation: FederalForm4137RecipientCalculation,
): FederalW2Form4137WorksheetTrace {
  const authorityIds = calculation.taxYear === 2024
    ? ['irs.form-4137.2024', 'irs.form-1040-instructions.2024'] as const
    : calculation.taxYear === 2025
      ? ['irs.form-4137.2025', 'irs.form-1040-instructions.2025'] as const
      : ['irs.form-4137.2026-draft', 'irs.form-1040.2026-draft', 'irs.schedule-1-a.additional-deductions.2026-draft'] as const;
  return {
    form: 'Form 4137',
    recipient: calculation.recipient,
    dataSource: calculation.dataSource,
    taxYear: calculation.taxYear,
    status: calculation.taxYear === 2026 ? 'needs_review' : 'calculated',
    authorityIds,
    employers: calculation.employers,
    lines: [
      { line: '2', amountCents: calculation.line2TipsReceivedCents },
      { line: '3', amountCents: calculation.line3TipsReportedCents },
      { line: '4', amountCents: calculation.line4UnreportedTipsCents },
      { line: '5', amountCents: calculation.line5UnderTwentyDollarTipsCents },
      { line: '6', amountCents: calculation.line6MedicareTipsCents },
      { line: '7', amountCents: calculation.line7SocialSecurityWageBaseCents },
      { line: '8', amountCents: calculation.line8WagesAndRailroadCompensationCents },
      { line: '9', amountCents: calculation.line9RemainingSocialSecurityWageBaseCents },
      { line: '10', amountCents: calculation.line10SocialSecurityTipsCents },
      { line: '11', amountCents: calculation.line11SocialSecurityTaxCents },
      { line: '12', amountCents: calculation.line12MedicareTaxCents },
      { line: '13', amountCents: calculation.line13Schedule2TaxCents },
    ],
    limitations: [
      'This trace is limited to non-RRTA employee tips. RRTA compensation is accepted only from the linked W-2 box 14 facts and is reconciled to the Form 4137 line 8 RRTA input.',
      'Line 1 employer rows retain month-level cash and charge tip totals and reported amounts; any source-document reference is taxpayer supplied and is not an independent evidence review.',
      'This calculation keeps integer cents and does not silently round to whole dollars.',
      'Form 1040 line 1c income, Form 8959 line 2 tips, and Schedule 2 line 5 payroll tax are connected to this W-2 calculation; the complete Form 1040 return remains outside this adapter.',
      'Timely prior-year December tips are included in this-year line 2 and line 3; timely current-year December tips reported by the following-year deadline are excluded from this-year Form 4137.',
      ...(calculation.taxYear === 2026 ? [
        'The 2026 Form 4137, Form 1040, and Schedule 1-A references are IRS early-release drafts; this worksheet is provisional and does not authorize filing.',
        'The 2026 Schedule 1-A qualified-tip deduction is not calculated here. W-2 Form 1040 calculation is blocked when W-2 box 7, box 12 code TP, or Form 4137 contains positive tips until the annual draft worksheet and eligibility evidence are reconciled.',
      ] : []),
    ],
  };
}

function calculateStandardDeductionCents(
  input: FederalW2AccuracyInput,
  annualRules: FederalW2AnnualRules,
  blockers: string[],
): number {
  if (input.filingStatus === 'married_separately' && input.mfsSpouseItemizes === undefined) {
    blockers.push('Married-filing-separately standard deduction requires the spouse itemization fact.');
    return 0;
  }
  if (input.filingStatus === 'married_separately' && input.mfsSpouseItemizes) {
    blockers.push('This W-2 adapter does not calculate the required MFS itemized return when the spouse itemizes.');
    return 0;
  }
  let deduction = annualRules.standardDeductionCents[input.filingStatus];
  const additionalAmount = input.filingStatus === 'single' || input.filingStatus === 'head_of_household'
    ? annualRules.additionalStandardDeductionCents.unmarriedOrHead
    : annualRules.additionalStandardDeductionCents.married;
  const primaryCount = Number(Boolean(input.primaryAge65OrOlder)) + Number(Boolean(input.primaryIsBlind));
  const spouseCount = input.filingStatus === 'married_jointly'
    ? Number(Boolean(input.spouseAge65OrOlder)) + Number(Boolean(input.spouseIsBlind))
    : 0;
  deduction += (primaryCount + spouseCount) * additionalAmount;
  return deduction;
}

function calculateEnhancedSeniorDeductionCents(
  input: FederalW2AccuracyInput,
  modifiedAdjustedGrossIncomeCents: number,
  annualRules: FederalW2AnnualRules,
  blockers: string[],
): number {
  if (!annualRules.supportsEnhancedSeniorDeduction) return 0;
  if (input.filingStatus === 'married_separately') return 0;
  const eligiblePeople = Number(Boolean(input.primaryAge65OrOlder)) + Number(Boolean(input.filingStatus === 'married_jointly' && input.spouseAge65OrOlder));
  if (eligiblePeople === 0) return 0;
  if (input.primaryAge65OrOlder && !input.primaryHasValidEmploymentSsn) {
    blockers.push('A taxpayer claiming the enhanced senior deduction must have a valid Social Security number.');
  }
  if (input.filingStatus === 'married_jointly' && input.spouseAge65OrOlder && !input.spouseHasValidEmploymentSsn) {
    blockers.push('A spouse claiming the enhanced senior deduction must have a valid Social Security number.');
  }
  assertWholeDollar(modifiedAdjustedGrossIncomeCents, 'Enhanced senior deduction modified adjusted gross income', blockers);
  if (blockers.length > 0) return 0;
  const threshold = filingStatusThreshold(input.filingStatus, 7_500_000, 15_000_000);
  const phaseoutPerPerson = percentOf(maxZero(modifiedAdjustedGrossIncomeCents - threshold), 6, 100);
  return eligiblePeople * maxZero(600_000 - phaseoutPerPerson);
}

function calculateSaltDeductionCents(
  input: FederalW2AccuracyInput,
  adjustedGrossIncomeCents: number,
  annualRules: FederalW2AnnualRules,
  blockers: string[],
): number {
  const itemized = input.itemizedDeductions;
  if (!itemized) return 0;
  if (!isCents(itemized.stateAndLocalTaxPaidCents) || !isCents(itemized.otherItemizedDeductionsCents ?? 0)) {
    blockers.push('Schedule A SALT and other itemized amounts must be non-negative safe integer cent amounts.');
    return 0;
  }
  if ((itemized.otherItemizedDeductionsCents ?? 0) !== 0) {
    blockers.push('Other Schedule A categories require their own worksheet adapters and cannot be silently added to this W-2 scope.');
  }
  if (itemized.hasForeignIncomeExclusion) {
    blockers.push('Schedule A SALT modified AGI with foreign exclusions requires the full worksheet adapter.');
  }
  assertWholeDollar(adjustedGrossIncomeCents, 'Schedule A SALT modified adjusted gross income', blockers);
  if (blockers.length > 0) return 0;
  const isMfs = input.filingStatus === 'married_separately';
  const upperCap = isMfs ? annualRules.salt.mfsUpperCapCents : annualRules.salt.upperCapCents;
  const floor = isMfs ? annualRules.salt.mfsFloorCents : annualRules.salt.floorCents;
  const threshold = isMfs ? annualRules.salt.mfsPhaseoutThresholdCents : annualRules.salt.phaseoutThresholdCents;
  const raw = itemized.stateAndLocalTaxPaidCents;
  if (raw <= floor) return raw;
  if (threshold === null || adjustedGrossIncomeCents <= threshold) return Math.min(raw, upperCap);
  // The 2025 Schedule A worksheet puts $40,000 on line 1 and $10,000 on
  // line 9, then tells an MFS filer to halve line 9 only on line 10.  Starting
  // with the $20,000 MFS cap before the 30% phaseout would materially
  // understate the deduction (for example, $12,500 rather than $5,000 at
  // $300,000 MFS modified AGI).  Keep the full worksheet amounts until the
  // final MFS step.  The direct input remains a limited W-2-engine feature;
  // the profile-backed endpoint routes all Schedule A facts to Phase 5 review.
  const fullWorksheetUpperCap = isMfs ? annualRules.salt.upperCapCents : upperCap;
  const fullWorksheetFloor = isMfs ? annualRules.salt.floorCents : floor;
  const phasedFullWorksheetCap = Math.max(
    fullWorksheetFloor,
    fullWorksheetUpperCap - percentOf(adjustedGrossIncomeCents - threshold, 30, 100),
  );
  const phasedCap = isMfs ? Math.floor(phasedFullWorksheetCap / 2) : phasedFullWorksheetCap;
  return Math.min(raw, phasedCap);
}

function calculateQbiDeductionCents(
  input: FederalW2AccuracyInput,
  taxableIncomeBeforeQbiCents: number,
  preferredIncomeCents: number,
  annualRules: FederalW2AnnualRules,
  blockers: string[],
): number {
  const businesses = input.scheduleCBusinesses ?? [];
  if (businesses.length === 0) return 0;
  if (!annualRules.supportsAdvancedForms) {
    blockers.push(`The ${annualRules.taxYear} Form 8995 package is not yet approved for this engine.`);
    return 0;
  }
  if (taxableIncomeBeforeQbiCents > annualRules.qbiSimpleLimitCents[input.filingStatus]) {
    blockers.push(`QBI above the ${annualRules.taxYear} Form 8995 simple-computation taxable-income limit requires Form 8995-A facts.`);
    return 0;
  }
  if (businesses.some((business) => business.usesAgriculturalOrHorticulturalCooperative)) {
    blockers.push('Agricultural or horticultural cooperative QBI requires its dedicated form path.');
    return 0;
  }
  const qbi = sumCents(businesses.map((business) => business.qualifiedBusinessIncomeCents));
  const qbiLimit = maxZero(taxableIncomeBeforeQbiCents - preferredIncomeCents);
  return Math.min(percentOf(qbi, 20, 100), percentOf(qbiLimit, 20, 100));
}

function calculateChildTaxCreditCents(
  input: FederalW2AccuracyInput,
  adjustedGrossIncomeCents: number,
  regularIncomeTaxBeforeCreditsCents: number,
  annualRules: FederalW2AnnualRules,
  blockers: string[],
): number {
  const facts = input.creditFacts;
  const childCount = facts?.qualifyingChildrenForCtc ?? 0;
  if (childCount === 0) return 0;
  if (annualRules.childTaxCreditPerChildCents === null) {
    blockers.push(`The ${annualRules.taxYear} Child Tax Credit form package is not yet approved for this engine.`);
    return 0;
  }
  if (!facts?.ctcEligibilityVerified) {
    blockers.push('Child Tax Credit requires resolved qualifying-child and SSN eligibility facts.');
    return 0;
  }
  const phaseoutThreshold = input.filingStatus === 'married_jointly' ? 40_000_000 : 20_000_000;
  const phaseoutSteps = adjustedGrossIncomeCents > phaseoutThreshold
    ? Math.ceil((adjustedGrossIncomeCents - phaseoutThreshold) / 100_000)
    : 0;
  const candidate = maxZero(childCount * annualRules.childTaxCreditPerChildCents - phaseoutSteps * 5_000);
  return Math.min(candidate, regularIncomeTaxBeforeCreditsCents);
}

function calculateMaximumBandEitcCents(
  input: FederalW2AccuracyInput,
  adjustedGrossIncomeCents: number,
  annualRules: FederalW2AnnualRules,
  blockers: string[],
): number {
  const facts = input.creditFacts;
  if (!facts) return 0;
  const childCount = facts.qualifyingChildrenForEitc;
  if (childCount === undefined) return 0;
  if (annualRules.eitcMaximums === null) {
    blockers.push(`The ${annualRules.taxYear} EITC table package is not yet approved for this engine.`);
    return 0;
  }
  if (!facts.eitcEligibilityVerified || !isCents(facts.earnedIncomeForEitcCents) || !isCents(facts.investmentIncomeForEitcCents)) {
    blockers.push('EITC requires resolved eligibility, earned-income, and investment-income facts.');
    return 0;
  }
  if (input.filingStatus === 'married_separately') {
    blockers.push('MFS EITC requires the separated-spouse exception facts and is outside this W-2 adapter.');
    return 0;
  }
  const rules = annualRules.eitcMaximums[childCount];
  const phaseoutStart = input.filingStatus === 'married_jointly'
    ? rules.phaseoutStartJointCents
    : rules.phaseoutStartOtherCents;
  if (facts.investmentIncomeForEitcCents > rules.investmentIncomeLimitCents) {
    return 0;
  }
  if (facts.earnedIncomeForEitcCents < rules.earnedIncomeAmountCents || Math.max(adjustedGrossIncomeCents, facts.earnedIncomeForEitcCents) > phaseoutStart) {
    blockers.push(`This W-2 adapter supports only the ${annualRules.taxYear} published EITC maximum-credit band; use the EIC table adapter for phase-in or phaseout rows.`);
    return 0;
  }
  return rules.maximumCreditCents;
}

function optionalMoneyTrace(key: string, label: string, amountCents: number | null): readonly TaxTraceValue[] {
  return amountCents === null ? [] : [{ key, label, amountCents }];
}

function createTrace(
  input: FederalW2AccuracyInput,
  outputs: FederalW2AccuracyOutputs,
  annualRules: FederalW2AnnualRules,
  warnings: readonly string[],
  preferentialLine16Worksheet?: FederalW2Line16WorksheetTrace,
): TaxScenarioCalculation['trace'] {
  const yearlyRules = federalW2RulesForTaxYear(annualRules.taxYear);
  const evaluatedRules: readonly TaxTraceRuleEvaluation[] = yearlyRules.map((definition) => ({
    ruleId: definition.id,
    ruleVersion: definition.version,
    formulaId: definition.implementation.formulaId,
    outcome: 'applied',
    authorityIds: definition.authorityIds,
  }));
  const intermediateValues: readonly TaxTraceValue[] = [
    { key: 'federalTaxableWages', label: 'Form W-2 box 1 wages', amountCents: outputs.federalTaxableWagesCents },
    { key: 'socialSecurityWages', label: 'Form W-2 boxes 3 plus 7 Social Security wages', amountCents: outputs.socialSecurityWagesCents },
    { key: 'medicareWages', label: 'Form W-2 box 5 Medicare wages', amountCents: outputs.medicareWagesCents },
    { key: 'additionalMedicareWages', label: 'Form 8959 taxable Medicare wages', amountCents: outputs.additionalMedicareWagesCents },
    { key: 'rrtaCompensation', label: 'Form 8959 line 14 RRTA compensation from W-2 box 14', amountCents: outputs.rrtaCompensationCents },
    { key: 'rrtaAdditionalMedicareTax', label: 'Form 8959 line 17 Additional Medicare Tax on RRTA compensation', amountCents: outputs.rrtaAdditionalMedicareTaxCents },
    { key: 'rrtaAdditionalMedicareTaxWithheld', label: 'Form 8959 line 23 RRTA Additional Medicare Tax withholding', amountCents: outputs.rrtaAdditionalMedicareTaxWithheldCents },
    { key: 'additionalMedicareTax', label: 'Form 8959 line 18 total Additional Medicare Tax', amountCents: outputs.additionalMedicareTaxCents },
    { key: 'additionalMedicareTaxWithheld', label: 'Form 8959 line 24 total Additional Medicare withholding', amountCents: outputs.additionalMedicareTaxWithheldCents },
    { key: 'federalWithholding', label: 'Form W-2 box 2 federal income tax withheld', amountCents: outputs.federalIncomeTaxWithheldCents },
    { key: 'qualifiedTipIncome', label: 'Qualified tip income before Schedule 1-A cap and phaseout', amountCents: outputs.qualifiedTipIncomeCents },
    { key: 'form4137UnreportedTipIncome', label: 'Form 4137 line 4 unreported tips included in Form 1040 line 1c', amountCents: outputs.form4137UnreportedTipIncomeCents },
    { key: 'form4137MedicareTips', label: 'Form 4137 line 6 tips included in Form 8959 line 2', amountCents: outputs.form4137MedicareTipsCents },
    { key: 'form4137PayrollTax', label: 'Form 4137 line 13 tax included in Schedule 2 line 5', amountCents: outputs.form4137PayrollTaxCents },
    { key: 'form8919Wages', label: 'Form 8919 line 6 wages included in Form 1040 line 1g and Form 8959 line 3', amountCents: outputs.form8919WagesCents },
    { key: 'form8919PayrollTax', label: 'Form 8919 line 13 tax included in Schedule 2 line 6', amountCents: outputs.form8919PayrollTaxCents },
    { key: 'qualifiedTipDeduction', label: 'Schedule 1-A qualified tips deduction', amountCents: outputs.qualifiedTipDeductionCents },
    { key: 'grossOvertimeCompensation', label: 'Gross overtime compensation included in wages', amountCents: outputs.grossOvertimeCompensationCents },
    { key: 'qualifiedOvertimeCompensation', label: 'Qualified overtime premium above regular rate', amountCents: outputs.qualifiedOvertimeCompensationCents },
    { key: 'qualifiedOvertimeDeduction', label: 'Schedule 1-A qualified overtime deduction', amountCents: outputs.qualifiedOvertimeDeductionCents },
    { key: 'adjustedGrossIncome', label: 'Adjusted gross income before Schedule 1-A deductions', amountCents: outputs.adjustedGrossIncomeCents },
    { key: 'schedule1ADeductions', label: 'Total Schedule 1-A deductions', amountCents: outputs.schedule1ADeductionsCents },
    { key: 'taxableIncome', label: 'Taxable income after QBI', amountCents: outputs.taxableIncomeCents },
    ...(preferentialLine16Worksheet?.lines.map(({ line, amountCents }) => {
      const isScheduleDWorksheet = preferentialLine16Worksheet.form === 'Schedule D Tax Worksheet (Form 1040 line 16)';
      return {
        key: `${isScheduleDWorksheet ? 'form1040ScheduleDTaxWorksheetLine' : 'form1040QdcgWorksheetLine'}${line}`,
        label: `${isScheduleDWorksheet ? 'Schedule D Tax Worksheet' : 'Form 1040 Qualified Dividends and Capital Gain Tax Worksheet'} line ${line}`,
        amountCents,
      };
    }) ?? []),
    ...optionalMoneyTrace('form1040Line16Tax', 'Form 1040 Line 16 Income Tax', outputs.regularIncomeTaxBeforeCreditsCents),
    { key: 'employeePayrollTax', label: 'Employee Social Security and Medicare tax, separately reported', amountCents: outputs.employeePayrollTaxCents },
    ...optionalMoneyTrace('returnTax', 'Form 1040 return tax excluding normal employee FICA', outputs.returnTaxCents),
    { key: 'totalPayments', label: 'Federal withholding, Form 8959 withholding, credits, and estimated payments', amountCents: outputs.totalPaymentsCents },
    ...optionalMoneyTrace('balanceDue', 'Final balance due', outputs.balanceDueCents),
    ...optionalMoneyTrace('refund', 'Final refund', outputs.refundCents),
  ];
  return {
    schemaVersion: '1.0',
    engineId: FEDERAL_W2_ACCURACY_ENGINE_ID,
    engineVersion: FEDERAL_W2_ACCURACY_ENGINE_VERSION,
    taxYear: input.taxYear,
    jurisdiction: FEDERAL_JURISDICTION,
    inputFingerprint: createDeterministicFingerprint(input),
    ruleSetFingerprint: createTaxRuleSetFingerprint(yearlyRules),
    precisionPolicy: 'integer cents; no implicit form rounding; Schedule 1-A and Schedule A whole-dollar inputs are required where the official form branches on dollars',
    evaluatedRules,
    intermediateValues,
    authorityIds: authorityIdsForRules(annualRules.taxYear),
    warnings,
  };
}

function unableToCalculate(
  status: 'needs_review' | 'unsupported',
  blockers: readonly string[],
  worksheets: readonly FederalW2WorksheetTrace[] = [],
): FederalW2AccuracyCalculation {
  return deepFreeze({ status, outputs: EMPTY_OUTPUTS, blockers, warnings: [], worksheets });
}

/**
 * Computes a deliberately explicit 2024–2026 federal W-2 compensation result.
 * It is intentionally not wired into the older dashboard engine yet: that
 * adapter has no lossless W-2-box contract and would discard material facts.
 */
export function calculateFederalW2Accuracy(input: FederalW2AccuracyInput): FederalW2AccuracyCalculation {
  const blockers: string[] = [];
  const warnings: string[] = [];
  const annualRules = annualRulesForTaxYear(input.taxYear);
  if (!annualRules) {
    return unableToCalculate('unsupported', [`Tax year ${input.taxYear} is outside the published 2024–2026 W-2 accuracy packages.`]);
  }
  if (!Array.isArray(input.w2Records) || input.w2Records.length === 0) {
    return unableToCalculate('needs_review', ['At least one Form W-2 is required; absent compensation is not assumed to be zero.']);
  }
  if (!input.primaryHasValidEmploymentSsn) {
    blockers.push('The primary taxpayer must have a valid employment Social Security number for this W-2 federal calculation package.');
  }
  if (input.filingStatus === 'married_jointly' && input.spouseHasValidEmploymentSsn === undefined) {
    blockers.push('Joint W-2 calculations require the spouse valid-employment-SSN fact.');
  }
  if (!isCents(input.estimatedTaxPaymentsCents ?? 0) || !isCents(input.otherOrdinaryIncomeCents ?? 0) || !isCents(input.shortTermCapitalGainCents ?? 0) || !isCents(input.longTermCapitalGainCents ?? 0) || !isCents(input.qualifiedDividendCents ?? 0) || !isCents(input.netInvestmentIncomeCents ?? 0)) {
    blockers.push('All supplemental income, investment-income, and payment values must be non-negative safe integer cent amounts.');
  }

  const activeRecords = resolveActiveW2Records(input.w2Records, blockers);
  for (const record of activeRecords) {
    if (input.taxYear === 2025
      && record.box7SocialSecurityTipsCents > 0
      && !Array.isArray(record.compensationLines)) {
      blockers.push(`${record.id}: positive Form W-2 box 7 tips require a complete compensation ledger before the 2025 qualified-tip deduction can be calculated.`);
    }
    if (input.taxYear === 2026) {
      if (!isCents(record.box12CodeTpTipsCents)) {
        blockers.push(`Form W-2 box 12 code TP is unresolved or invalid for ${record.id}; enter an explicit source amount, including zero.`);
      }
      if (record.box14bTippedOccupationCodes !== undefined
        && record.box14bTippedOccupationCodes !== null
        && !isValidTippedOccupationCodes(record.box14bTippedOccupationCodes)) {
        blockers.push(`Form W-2 box 14b tipped-occupation codes are malformed for ${record.id}; use up to two distinct three-digit source codes.`);
      }
      if (Array.isArray(record.box14bTippedOccupationCodes)
        && record.box14bTippedOccupationCodes.some((code) => !isRecognized2026TippedOccupationCode(code))) {
        blockers.push(`Form W-2 box 14b contains a code not recognized in the retained IRS 2026 Tipped Occupations list for ${record.id}; preserve the source transcription and resolve it before calculation.`);
      }
      if (isCents(record.box12CodeTpTipsCents) && record.box12CodeTpTipsCents > 0
        && (!isValidTippedOccupationCodes(record.box14bTippedOccupationCodes)
          || record.box14bTippedOccupationCodes.length === 0)) {
        blockers.push(`Positive Form W-2 box 12 code TP tips require one or two source-reported box 14b occupation codes for ${record.id}.`);
      }
      if (isCents(record.box12CodeTpTipsCents) && record.box12CodeTpTipsCents === 0
        && isValidTippedOccupationCodes(record.box14bTippedOccupationCodes)
        && record.box14bTippedOccupationCodes.length > 0) {
        blockers.push(`Form W-2 box 14b occupation codes are present without positive box 12 code TP tips for ${record.id}; reconcile the source form.`);
      }
    } else if ((record.box12CodeTpTipsCents !== undefined && record.box12CodeTpTipsCents !== null)
      || (record.box14bTippedOccupationCodes !== undefined && record.box14bTippedOccupationCodes !== null)) {
      blockers.push(`Form W-2 box 12 code TP and box 14b tipped-occupation codes are valid only for tax year 2026; ${record.id} contains year-inapplicable facts.`);
    }
    if (!isCents(record.box14RrtaCompensationCents)) {
      blockers.push(`Form W-2 box 14 RRTA compensation is unresolved for ${record.id}; enter an explicit amount, including zero.`);
    }
    if (!isCents(record.box14AdditionalMedicareTaxWithheldCents)) {
      blockers.push(`Form W-2 box 14 RRTA Additional Medicare withholding is unresolved for ${record.id}; enter an explicit amount, including zero.`);
    }
    if (input.taxYear !== 2025
      && ((isCents(record.box14RrtaCompensationCents) && record.box14RrtaCompensationCents > 0)
        || (isCents(record.box14AdditionalMedicareTaxWithheldCents) && record.box14AdditionalMedicareTaxWithheldCents > 0))) {
      blockers.push(`RRTA Form 8959 calculation is implemented only for tax year 2025; ${record.id} has a nonzero RRTA box 14 amount.`);
    }
    if (isCents(record.box14RrtaCompensationCents)
      && isCents(record.box14AdditionalMedicareTaxWithheldCents)
      && record.box14AdditionalMedicareTaxWithheldCents > percentOf(
        record.box14RrtaCompensationCents,
        ADDITIONAL_MEDICARE_RATE.numerator,
        ADDITIONAL_MEDICARE_RATE.denominator,
      )) {
      blockers.push(`Form W-2 box 14 RRTA Additional Medicare withholding exceeds 0.9% of RRTA compensation for ${record.id}; review the source values.`);
    }
  }
  const has2026W2TipReport = input.taxYear === 2026 && activeRecords.some((record) =>
    record.box7SocialSecurityTipsCents > 0
      || (isCents(record.box12CodeTpTipsCents) && record.box12CodeTpTipsCents > 0),
  );
  if (has2026W2TipReport) {
    blockers.push('2026 W-2 tip income cannot enter the return calculation until the draft Schedule 1-A qualified-tip worksheet, Form 4137 line 1 column (c), occupation facts, and eligibility evidence are reconciled. The draft Form 4137 preview remains provisional.');
  }
  if (input.form4137Facts && input.taxYear !== 2024 && input.taxYear !== 2025 && input.taxYear !== 2026) {
    blockers.push('Form 4137 month-level calculation is available only in the retained 2024–2026 rule packages.');
  }
  if (input.form8919Facts && input.taxYear !== 2024 && input.taxYear !== 2025 && input.taxYear !== 2026) {
    blockers.push('Form 8919 calculation is available only in the retained 2024–2026 rule packages.');
  }
  if (!input.form4137Facts && activeRecords.some((record) =>
    typeof record.box8AllocatedTipsCents === 'number' && record.box8AllocatedTipsCents > 0,
  )) {
    blockers.push(`Nonzero Form W-2 box 8 allocated tips require the ${input.taxYear} month-level Form 4137 facts and downstream form reconciliation.`);
  }
  const classifiedRecords = activeRecords
    .map((record) => validateAndClassifyRecord(record, annualRules, blockers))
    .filter((record): record is ClassifiedW2Record => record !== undefined);
  if (input.filingStatus !== 'married_jointly' && classifiedRecords.some((record) => record.record.recipient === 'spouse')) {
    blockers.push('A non-joint federal return cannot include a spouse Form W-2; model that spouse on the separate return instead.');
  }
  if (blockers.length > 0) {
    const worksheets = has2026W2TipReport
      ? [create2026Schedule1ATipInputReviewTrace(activeRecords, input.form4137Facts)]
      : [];
    return unableToCalculate('needs_review', blockers, worksheets);
  }

  const businesses = input.scheduleCBusinesses ?? [];
  if (!annualRules.supportsAdvancedForms && (businesses.length > 0 || (input.netInvestmentIncomeCents ?? 0) > 0)) {
    blockers.push(`The ${annualRules.taxYear} Schedule SE/Form 8960 package is not yet approved for this engine.`);
  }
  const businessByRecipient: Record<W2Recipient, FederalW2ScheduleCBusiness[]> = { primary: [], spouse: [] };
  const businessIds = new Set<string>();
  for (const business of businesses) {
    if (!business.id || businessIds.has(business.id)) blockers.push(`Schedule C business ID ${business.id || '(missing)'} must be unique.`);
    businessIds.add(business.id);
    if (!isCents(business.netProfitCents) || !isCents(business.qualifiedBusinessIncomeCents)) {
      blockers.push(`Schedule C business ${business.id || '(missing)'} needs non-negative net-profit and reconciled-QBI amounts in cents.`);
      continue;
    }
    if (business.qualifiedBusinessIncomeCents > business.netProfitCents) {
      blockers.push(`Schedule C business ${business.id}: reconciled QBI cannot exceed its net profit in this simple adapter.`);
    }
    businessByRecipient[business.recipient].push(business);
  }
  if (input.filingStatus !== 'married_jointly' && businessByRecipient.spouse.length > 0) {
    blockers.push('A non-joint federal return cannot include spouse Schedule C income.');
  }
  if (blockers.length > 0) return unableToCalculate('needs_review', blockers);

  const federalTaxableWagesCents = sumCents(classifiedRecords.map(({ record }) => record.box1FederalTaxableWagesCents));
  const socialSecurityWagesCents = sumCents(classifiedRecords.map((record) => record.socialSecurityWagesCents));
  const medicareWagesCents = sumCents(classifiedRecords.map(({ record }) => record.box5MedicareWagesCents));
  const federalIncomeTaxWithheldCents = sumCents(classifiedRecords.map(({ record }) => record.box2FederalIncomeTaxWithheldCents));
  const socialSecurityTaxWithheldCents = sumCents(classifiedRecords.map(({ record }) => record.box4SocialSecurityTaxWithheldCents));
  const medicareTaxWithheldCents = sumCents(classifiedRecords.map(({ record }) => record.box6MedicareTaxWithheldCents));
  const grossOvertimeCompensationCents = sumCents(classifiedRecords.map((record) => record.grossOvertimeCents));
  const qualifiedOvertimeCompensationCents = sumCents(classifiedRecords.map((record) => record.qualifiedOvertimeCents));
  const qualifiedTipRecipients = new Set<W2Recipient>();
  const qualifiedOvertimeRecipients = new Set<W2Recipient>();
  for (const classified of classifiedRecords) {
    if (classified.qualifiedTipIncomeCents > 0) {
      qualifiedTipRecipients.add(classified.record.recipient);
      if (classified.record.box5MedicareWagesCents > annualRules.socialSecurityWageBaseCents) {
        blockers.push(`${classified.record.id}: qualified tips with Form W-2 box 5 above the Social Security wage base require the Schedule 1-A instructions and are not approximated.`);
      }
    }
    if (classified.qualifiedOvertimeCents > 0) qualifiedOvertimeRecipients.add(classified.record.recipient);
  }
  if (input.filingStatus === 'married_jointly') {
    if ((qualifiedTipRecipients.has('spouse') || qualifiedOvertimeRecipients.has('spouse')) && !input.spouseHasValidEmploymentSsn) {
      blockers.push('A spouse claiming the qualified-tip or qualified-overtime deduction must have a valid Social Security number.');
    }
  }

  const recipientSocialSecurityWages: Record<W2Recipient, number> = { primary: 0, spouse: 0 };
  const recipientSocialSecurityWithheld: Record<W2Recipient, number> = { primary: 0, spouse: 0 };
  const rrtaCompensationByRecipient: Record<W2Recipient, number> = { primary: 0, spouse: 0 };
  const recipientEmployerCount: Record<W2Recipient, Set<string>> = { primary: new Set<string>(), spouse: new Set<string>() };
  for (const classified of classifiedRecords) {
    recipientSocialSecurityWages[classified.record.recipient] += classified.socialSecurityWagesCents;
    recipientSocialSecurityWithheld[classified.record.recipient] += classified.record.box4SocialSecurityTaxWithheldCents;
    rrtaCompensationByRecipient[classified.record.recipient] += classified.record.box14RrtaCompensationCents ?? 0;
    recipientEmployerCount[classified.record.recipient].add(classified.record.employerId);
  }

  let form4137Assessment: FederalForm4137Calculation | undefined;
  if (input.form4137Facts) {
    const expectedEmployersByRecipient: Record<W2Recipient, string[]> = { primary: [], spouse: [] };
    const allocatedTipsByRecipientEmployer: Record<string, number> = {};
    for (const record of activeRecords) {
      if (!expectedEmployersByRecipient[record.recipient].includes(record.employerId)) {
        expectedEmployersByRecipient[record.recipient].push(record.employerId);
      }
      const key = `${record.recipient}:${record.employerId}`;
      if (!isCents(record.box8AllocatedTipsCents)) {
        blockers.push(`Form W-2 box 8 allocated tips are missing or invalid for ${record.id}; enter an explicit amount, including zero.`);
        continue;
      }
      const combined = (allocatedTipsByRecipientEmployer[key] ?? 0) + record.box8AllocatedTipsCents;
      if (!isCents(combined)) {
        blockers.push(`Combined Form W-2 box 8 allocated tips are unsafe for ${record.recipient} employer ${record.employerId}.`);
        continue;
      }
      allocatedTipsByRecipientEmployer[key] = combined;
    }
    form4137Assessment = calculateFederalForm4137({
      taxYear: input.taxYear as 2024 | 2025 | 2026,
      recipients: input.form4137Facts,
      expectedEmployersByRecipient,
      socialSecurityWagesByRecipient: recipientSocialSecurityWages,
      allocatedTipsByRecipientEmployer,
    });
    blockers.push(...form4137Assessment.blockers);
    for (const recipient of ['primary', 'spouse'] as const) {
      const form4137Recipient = input.form4137Facts.find((record) => record.recipient === recipient);
      if (form4137Recipient && form4137Recipient.rrtaCompensationCents !== rrtaCompensationByRecipient[recipient]) {
        blockers.push(`Form 4137 RRTA compensation for ${recipient} must equal the sum of active Form W-2 box 14 RRTA compensation amounts.`);
      }
    }
  }
  if (input.filingStatus !== 'married_jointly'
    && input.form4137Facts?.some((recipient) => recipient.recipient === 'spouse')) {
    blockers.push('A non-joint federal return cannot include a spouse Form 4137; model that spouse on a separate return.');
  }
  const form4137SocialSecurityTipsByRecipient: Record<W2Recipient, number> = { primary: 0, spouse: 0 };
  for (const recipient of form4137Assessment?.recipients ?? []) {
    form4137SocialSecurityTipsByRecipient[recipient.recipient] = recipient.line10SocialSecurityTipsCents;
  }

  let form8919Assessment: FederalForm8919Calculation | undefined;
  if (input.form8919Facts) {
    const requiredRecipients = input.filingStatus === 'married_jointly'
      ? ['primary', 'spouse'] as const
      : ['primary'] as const;
    const form4137Line10ByRecipient: Record<W2Recipient, number> = { ...form4137SocialSecurityTipsByRecipient };
    const wageBaseByRecipient: FederalForm8919RecipientWageBaseInput[] = requiredRecipients.map((recipient) => ({
      recipient,
      socialSecurityWagesAndTipsCents: recipientSocialSecurityWages[recipient],
      rrtaCompensationCents: rrtaCompensationByRecipient[recipient],
      form4137Line10Cents: form4137Line10ByRecipient[recipient],
    }));
    form8919Assessment = calculateFederalForm8919({
      taxYear: input.taxYear as FederalForm8919SupportedTaxYear,
      recipients: input.form8919Facts,
      requiredRecipients,
      wageBaseByRecipient,
    });
    blockers.push(...form8919Assessment.blockers);
    warnings.push(...form8919Assessment.warnings);
  }
  if (annualRules.taxYear === 2026
    && (form4137Assessment?.recipients.some((recipient) => recipient.employers.some((employer) => employer.totalTipsReceivedCents > 0)) ?? false)) {
    blockers.push('2026 W-2 tip income cannot enter the return calculation until the draft Schedule 1-A qualified-tip worksheet, Form 4137 line 1 column (c), occupation facts, and eligibility evidence are reconciled. The draft Form 4137 preview remains provisional.');
    const worksheets: FederalW2WorksheetTrace[] = [
      ...(form4137Assessment?.recipients.map(createForm4137WorksheetTrace) ?? []),
      create2026Schedule1ATipInputReviewTrace(activeRecords, input.form4137Facts, form4137Assessment),
    ];
    return unableToCalculate('needs_review', blockers, worksheets);
  }
  if (blockers.length > 0) return unableToCalculate('needs_review', blockers);

  const form4137UnreportedTipIncomeCents = form4137Assessment?.line4UnreportedTipsCents ?? 0;
  const form4137MedicareTipsCents = form4137Assessment?.line6MedicareTipsCents ?? 0;
  const form4137PayrollTaxCents = form4137Assessment?.line13Schedule2TaxCents ?? 0;
  const form8919WagesCents = form8919Assessment?.form8919WagesCents ?? 0;
  const form8919SocialSecurityTaxCents = form8919Assessment?.form8919SocialSecurityTaxCents ?? 0;
  const form8919MedicareTaxCents = form8919Assessment?.form8919MedicareTaxCents ?? 0;
  const form8919PayrollTaxCents = form8919Assessment?.form8919TaxCents ?? 0;
  if (form8919WagesCents > 0
    && input.creditFacts?.eitcEligibilityVerified
    && input.creditFacts.earnedIncomeForEitcIncludesForm8919Wages !== true) {
    blockers.push('The EITC earned-income amount must explicitly include Form 8919 line 6 wages before an EITC calculation can use these facts.');
  }
  if (blockers.length > 0) return unableToCalculate('needs_review', blockers);
  for (const recipient of form4137Assessment?.recipients ?? []) {
    if (recipient.qualifiedUnreportedTipsCents > 0) qualifiedTipRecipients.add(recipient.recipient);
  }
  const schedule1ATipEmployerRows = createSchedule1AQualifiedTipsEmployerRows(
    classifiedRecords,
    form4137Assessment,
    input.form4137Facts,
    blockers,
  );
  const qualifiedTipsFromWorksheetRowsCents = checkedSumCents(
    schedule1ATipEmployerRows.map(({ worksheetQualifiedTipsCents }) => worksheetQualifiedTipsCents),
  );
  if (qualifiedTipsFromWorksheetRowsCents === undefined) {
    blockers.push('Combined qualified tips from Schedule 1-A employer rows exceed safe integer cents.');
  }
  const form4137EmployerRowFiled = (form4137Assessment?.recipients.some((recipient) =>
    recipient.employers.some((employer) => employer.unreportedTipsCents > 0),
  ) ?? false) || activeRecords.some((record) => (record.box8AllocatedTipsCents ?? 0) > 0);
  if (schedule1ATipEmployerRows.length > 1 && form4137EmployerRowFiled) {
    blockers.push('Qualified unreported tips from more than one employer remain needs_review until each employer’s qualified subset included in Form 4137 line 1(c) is independently reconciled to the 2025 multiple-employer worksheet.');
  }
  if (schedule1ATipEmployerRows.length > 5) {
    blockers.push('The 2025 Schedule 1-A qualified-tips employer worksheet has five rows; more than five qualified employee/employer rows require an attached-source worksheet review.');
  }
  if (blockers.length > 0) return unableToCalculate('needs_review', blockers);
  const qualifiedTipIncomeCents = qualifiedTipsFromWorksheetRowsCents ?? 0;
  const combinedTipCandidate = annualRules.taxYear === 2025 && input.schedule1ABusinessTipCandidateEvidence
    ? calculatePhase2Schedule1ACombinedTipCandidate({
        ...input.schedule1ABusinessTipCandidateEvidence,
        taxYear: 2025,
        filingStatus: input.filingStatus,
        employeeQualifiedTipsCents: qualifiedTipIncomeCents,
      })
    : undefined;
  const combinedTipBusinessLine5Cents = combinedTipCandidate?.lines.find(({ line }) => line === '5');
  if (combinedTipCandidate && combinedTipCandidate.status !== 'candidate_only'
    && combinedTipCandidate.status !== 'ineligible') {
    blockers.push(...combinedTipCandidate.blockers);
  }
  if (combinedTipCandidate && combinedTipBusinessLine5Cents && 'amountCents' in combinedTipBusinessLine5Cents
    && combinedTipBusinessLine5Cents.amountCents > 0) {
    blockers.push('Positive Schedule 1-A business-tip candidate amounts are traced for review only; Schedule C, Schedule SE, complete Form 1040 AGI/MAGI, and the combined deduction are not integrated into this W-2 tax calculation.');
  }
  const employeeSocialSecurityTaxCents = (['primary', 'spouse'] as const)
    .filter((recipient) => input.filingStatus === 'married_jointly' || recipient === 'primary')
    .reduce((total, recipient) => total + percentOf(
      Math.min(annualRules.socialSecurityWageBaseCents, recipientSocialSecurityWages[recipient]),
      SOCIAL_SECURITY_RATE.numerator,
      SOCIAL_SECURITY_RATE.denominator,
    ), 0);
  let excessSocialSecurityCreditCents = 0;
  let employerRefundRequiredForExcessSocialSecurityCents = 0;
  for (const recipient of ['primary', 'spouse'] as const) {
    if (recipient === 'spouse' && input.filingStatus !== 'married_jointly') continue;
    const finalLiability = percentOf(
      Math.min(annualRules.socialSecurityWageBaseCents, recipientSocialSecurityWages[recipient]),
      SOCIAL_SECURITY_RATE.numerator,
      SOCIAL_SECURITY_RATE.denominator,
    );
    const excess = maxZero(recipientSocialSecurityWithheld[recipient] - finalLiability);
    if (excess === 0) continue;
    if (recipientEmployerCount[recipient].size > 1) excessSocialSecurityCreditCents += excess;
    else employerRefundRequiredForExcessSocialSecurityCents += excess;
  }
  const employeeMedicareTaxCents = percentOf(medicareWagesCents, MEDICARE_RATE.numerator, MEDICARE_RATE.denominator);

  const scheduleCNetProfitCents = sumCents(businesses.map((business) => business.netProfitCents));
  const selfEmploymentByRecipient: Record<W2Recipient, { netEarningsCents: number; socialSecurityTaxCents: number; medicareTaxCents: number }> = {
    primary: { netEarningsCents: 0, socialSecurityTaxCents: 0, medicareTaxCents: 0 },
    spouse: { netEarningsCents: 0, socialSecurityTaxCents: 0, medicareTaxCents: 0 },
  };
  for (const recipient of ['primary', 'spouse'] as const) {
    const netProfitCents = sumCents(businessByRecipient[recipient].map((business) => business.netProfitCents));
    if (netProfitCents === 0) continue;
    const netEarningsCents = percentOf(netProfitCents, SELF_EMPLOYMENT_NET_EARNINGS_RATE.numerator, SELF_EMPLOYMENT_NET_EARNINGS_RATE.denominator);
    const remainingSocialSecurityBase = maxZero(
      annualRules.socialSecurityWageBaseCents
      - recipientSocialSecurityWages[recipient]
      - rrtaCompensationByRecipient[recipient]
      - form4137SocialSecurityTipsByRecipient[recipient]
      - (form8919Assessment?.line10WagesSubjectToSocialSecurityByRecipient[recipient] ?? 0),
    );
    const socialSecurityTaxCents = percentOf(
      Math.min(netEarningsCents, remainingSocialSecurityBase),
      SELF_EMPLOYMENT_SOCIAL_SECURITY_RATE.numerator,
      SELF_EMPLOYMENT_SOCIAL_SECURITY_RATE.denominator,
    );
    const medicareTaxCents = percentOf(netEarningsCents, SELF_EMPLOYMENT_MEDICARE_RATE.numerator, SELF_EMPLOYMENT_MEDICARE_RATE.denominator);
    selfEmploymentByRecipient[recipient] = { netEarningsCents, socialSecurityTaxCents, medicareTaxCents };
  }
  const selfEmploymentNetEarningsCents = selfEmploymentByRecipient.primary.netEarningsCents + selfEmploymentByRecipient.spouse.netEarningsCents;
  const selfEmploymentTaxCents = selfEmploymentByRecipient.primary.socialSecurityTaxCents + selfEmploymentByRecipient.primary.medicareTaxCents + selfEmploymentByRecipient.spouse.socialSecurityTaxCents + selfEmploymentByRecipient.spouse.medicareTaxCents;
  const halfSelfEmploymentTaxDeductionCents = Math.round(selfEmploymentTaxCents / 2);

  const otherOrdinaryIncomeCents = input.otherOrdinaryIncomeCents ?? 0;
  const shortTermCapitalGainCents = input.shortTermCapitalGainCents ?? 0;
  const longTermCapitalGainCents = input.longTermCapitalGainCents ?? 0;
  const qualifiedDividendCents = input.qualifiedDividendCents ?? 0;
  const preferredIncomeCents = longTermCapitalGainCents + qualifiedDividendCents;
  const grossIncomeCents = federalTaxableWagesCents + form4137UnreportedTipIncomeCents + form8919WagesCents + scheduleCNetProfitCents + otherOrdinaryIncomeCents + shortTermCapitalGainCents + preferredIncomeCents;
  const adjustedGrossIncomeCents = maxZero(grossIncomeCents - halfSelfEmploymentTaxDeductionCents);

  const enhancedSeniorEligiblePeople = Number(Boolean(input.primaryAge65OrOlder))
    + Number(Boolean(input.filingStatus === 'married_jointly' && input.spouseAge65OrOlder));
  const schedule1AMagiRequired = annualRules.taxYear === 2025
    && input.filingStatus !== 'married_separately'
    && (qualifiedTipIncomeCents > 0
      || qualifiedOvertimeCompensationCents > 0
      || enhancedSeniorEligiblePeople > 0);
  const businessLine5IsSourceResolvedZero = Boolean(combinedTipCandidate?.businesses.length
    && combinedTipBusinessLine5Cents !== undefined
    && 'amountCents' in combinedTipBusinessLine5Cents
    && combinedTipBusinessLine5Cents.amountCents === 0);
  if (annualRules.taxYear === 2025
    && qualifiedTipIncomeCents > 0
    && input.schedule1ABusinessTipFactsReviewedZero !== true
    && !businessLine5IsSourceResolvedZero) {
    blockers.push('2025 Schedule 1-A line 5 business tips are unresolved; the W-2 adapter cannot enter zero or calculate the employee-tip deduction until a source-complete reviewed zero is established.');
  }
  const schedule1AMagi = resolveSchedule1AMagiLine3(
    input,
    adjustedGrossIncomeCents,
    schedule1AMagiRequired,
    blockers,
  );
  const schedule1AMagiCents = schedule1AMagi?.line3Cents ?? adjustedGrossIncomeCents;
  const schedule1AMagiPartILines = schedule1AMagi?.partILines ?? [];

  if (qualifiedTipIncomeCents > 0) {
    if (input.filingStatus !== 'married_separately' && qualifiedTipRecipients.has('primary') && !input.primaryHasValidEmploymentSsn) {
      blockers.push('Qualified-tip deduction requires a valid employment Social Security number.');
    }
  }
  const qualifiedTipPhaseout = calculateSchedule1APhaseoutDeduction(
    qualifiedTipIncomeCents,
    2_500_000,
    schedule1AMagiCents,
    schedule1AMagiPartILines,
    input.filingStatus,
    blockers,
    'Qualified-tip deduction',
    annualRules,
  );
  const qualifiedOvertimePhaseout = calculateSchedule1APhaseoutDeduction(
    qualifiedOvertimeCompensationCents,
    input.filingStatus === 'married_jointly' ? 2_500_000 : 1_250_000,
    schedule1AMagiCents,
    schedule1AMagiPartILines,
    input.filingStatus,
    blockers,
    'Qualified-overtime deduction',
    annualRules,
  );
  const qualifiedTipDeductionCents = qualifiedTipPhaseout.deductionCents;
  const qualifiedOvertimeDeductionCents = qualifiedOvertimePhaseout.deductionCents;
  const enhancedSeniorDeductionCents = calculateEnhancedSeniorDeductionCents(input, schedule1AMagiCents, annualRules, blockers);
  const form4952Blockers: string[] = [];
  const form4952Worksheet = calculateFederalW2Form4952Worksheet(input, form4952Blockers);
  const saltDeductionCents = calculateSaltDeductionCents(input, adjustedGrossIncomeCents, annualRules, blockers);
  if (schedule1AMagi?.hasNonzeroAddbacks) {
    blockers.push('Nonzero Puerto Rico or foreign-income MAGI addbacks affect NIIT, other Form 1040 worksheets, and source reconciliation outside this W-2 adapter; the correctly derived Schedule 1-A candidate remains review-only and return outputs are blocked.');
  }
  if (blockers.length > 0) {
    const schedule1AReviewWorksheets: FederalW2WorksheetTrace[] = annualRules.taxYear === 2025
      ? [
          ...(combinedTipCandidate ? [combinedTipCandidate] : []),
          createSchedule1AQualifiedOvertimeWorksheetTrace(qualifiedOvertimePhaseout),
          createSchedule1AQualifiedTipsWorksheetTrace(qualifiedTipPhaseout, schedule1ATipEmployerRows),
        ]
      : [];
    return unableToCalculate('needs_review', blockers, schedule1AReviewWorksheets);
  }

  const standardDeductionCents = calculateStandardDeductionCents(input, annualRules, blockers);
  if (blockers.length > 0) return unableToCalculate('needs_review', blockers);
  const investmentInterestDeductionCents = form4952Worksheet?.lines.find(({ line }) => line === '8')?.amountCents ?? 0;
  const itemizedDeductionCents = saltDeductionCents + investmentInterestDeductionCents;
  const standardOrItemizedDeductionCents = Math.max(standardDeductionCents, itemizedDeductionCents);
  const schedule1ADeductionsCents = qualifiedTipDeductionCents + qualifiedOvertimeDeductionCents + enhancedSeniorDeductionCents;
  const taxableIncomeBeforeQbiCents = maxZero(adjustedGrossIncomeCents - standardOrItemizedDeductionCents - schedule1ADeductionsCents);
  const qbiDeductionCents = calculateQbiDeductionCents(input, taxableIncomeBeforeQbiCents, preferredIncomeCents, annualRules, blockers);
  if (blockers.length > 0) return unableToCalculate('needs_review', blockers);
  const taxableIncomeCents = maxZero(taxableIncomeBeforeQbiCents - qbiDeductionCents);
  const line16Blockers: string[] = [...form4952Blockers];
  const line16FilingStatus = input.filingStatus === 'qualifying_surviving_spouse'
    ? 'married_jointly'
    : input.filingStatus;
  let preferentialLine16Worksheet: FederalW2Line16WorksheetTrace | undefined;
  let calculatedLine16TaxCents: number | undefined;
  if (preferredIncomeCents > 0) {
    const preferentialResult = calculateFederalW2PreferentialLine16(input, annualRules, taxableIncomeCents, form4952Worksheet);
    if ('calculation' in preferentialResult) {
      preferentialLine16Worksheet = preferentialResult.calculation.trace;
      calculatedLine16TaxCents = preferentialResult.calculation.taxCents;
    } else {
      line16Blockers.push(preferentialResult.blocker);
    }
  } else {
    calculatedLine16TaxCents = calculateFederalForm1040Line16TaxCents(taxableIncomeCents, line16FilingStatus, input.taxYear);
  }
  const regularIncomeTaxBeforeCreditsCents = calculatedLine16TaxCents ?? null;
  if (calculatedLine16TaxCents === undefined) {
    line16Blockers.push(
      'The IRS has published only draft 2026 Form 1040 tax-table materials; final 2026 instructions are required before calculating line 16 for positive taxable income.',
    );
  }
  const line16TaxIsAvailable = regularIncomeTaxBeforeCreditsCents !== null;
  const childTaxCreditCents = line16TaxIsAvailable
    ? calculateChildTaxCreditCents(input, adjustedGrossIncomeCents, regularIncomeTaxBeforeCreditsCents, annualRules, blockers)
    : null;
  if (!line16TaxIsAvailable && (input.creditFacts?.ctcEligibilityVerified === true || (input.creditFacts?.qualifyingChildrenForCtc ?? 0) > 0)) {
    line16Blockers.push('The nonrefundable Child Tax Credit limitation cannot be calculated while Form 1040 line 16 is unavailable.');
  }
  const earnedIncomeCreditCents = calculateMaximumBandEitcCents(input, adjustedGrossIncomeCents, annualRules, blockers);
  if (blockers.length > 0) return unableToCalculate('needs_review', blockers);
  const federalIncomeTaxAfterCreditsCents = regularIncomeTaxBeforeCreditsCents === null || childTaxCreditCents === null
    ? null
    : maxZero(regularIncomeTaxBeforeCreditsCents - childTaxCreditCents);

  const additionalMedicareThresholdCents = annualRules.additionalMedicareThresholdCents[input.filingStatus];
  const medicareWagesAndForm4137TipsCents = medicareWagesCents + form4137MedicareTipsCents + form8919WagesCents;
  const additionalMedicareWagesCents = maxZero(medicareWagesAndForm4137TipsCents - additionalMedicareThresholdCents);
  const additionalMedicareSeIncomeCents = maxZero(
    medicareWagesAndForm4137TipsCents + selfEmploymentNetEarningsCents - additionalMedicareThresholdCents,
  ) - additionalMedicareWagesCents;
  const additionalMedicareWageTaxCents = percentOf(additionalMedicareWagesCents, ADDITIONAL_MEDICARE_RATE.numerator, ADDITIONAL_MEDICARE_RATE.denominator);
  const additionalMedicareSeTaxCents = percentOf(additionalMedicareSeIncomeCents, ADDITIONAL_MEDICARE_RATE.numerator, ADDITIONAL_MEDICARE_RATE.denominator);
  const rrtaCompensationCents = sumCents(classifiedRecords.map(({ record }) => record.box14RrtaCompensationCents ?? 0));
  const rrtaAdditionalMedicareTaxCents = percentOf(
    maxZero(rrtaCompensationCents - additionalMedicareThresholdCents),
    ADDITIONAL_MEDICARE_RATE.numerator,
    ADDITIONAL_MEDICARE_RATE.denominator,
  );
  const rrtaAdditionalMedicareTaxWithheldCents = sumCents(classifiedRecords.map(({ record }) => record.box14AdditionalMedicareTaxWithheldCents ?? 0));
  const additionalMedicareTaxCents = additionalMedicareWageTaxCents + additionalMedicareSeTaxCents + rrtaAdditionalMedicareTaxCents;
  const regularMedicareWithholdingCents = percentOf(medicareWagesCents, MEDICARE_RATE.numerator, MEDICARE_RATE.denominator);
  if (medicareTaxWithheldCents < regularMedicareWithholdingCents) {
    warnings.push('Form 8959 line 22 withholding is floored at zero because W-2 box 6 is below the aggregate line 21 regular Medicare amount on Form W-2 box 5 wages; review the payroll record for a correction or rounding difference.');
  }
  const additionalMedicareTaxWithheldCents = maxZero(medicareTaxWithheldCents - regularMedicareWithholdingCents) + rrtaAdditionalMedicareTaxWithheldCents;

  const netInvestmentIncomeCents = input.netInvestmentIncomeCents ?? 0;
  const niitThresholdCents = annualRules.netInvestmentIncomeTaxThresholdCents[input.filingStatus];
  const netInvestmentIncomeTaxCents = percentOf(
    Math.min(netInvestmentIncomeCents, maxZero(adjustedGrossIncomeCents - niitThresholdCents)),
    38,
    1000,
  );
  const returnTaxCents = federalIncomeTaxAfterCreditsCents === null
    ? null
    : federalIncomeTaxAfterCreditsCents + selfEmploymentTaxCents + additionalMedicareTaxCents + netInvestmentIncomeTaxCents + form4137PayrollTaxCents + form8919PayrollTaxCents;
  const totalPaymentsCents = federalIncomeTaxWithheldCents + additionalMedicareTaxWithheldCents + excessSocialSecurityCreditCents + earnedIncomeCreditCents + (input.estimatedTaxPaymentsCents ?? 0);
  const balanceAfterPaymentsCents = returnTaxCents === null ? null : returnTaxCents - totalPaymentsCents;
  const outputs: FederalW2AccuracyOutputs = {
    federalTaxableWagesCents,
    socialSecurityWagesCents,
    medicareWagesCents,
    additionalMedicareWagesCents,
    federalIncomeTaxWithheldCents,
    socialSecurityTaxWithheldCents,
    medicareTaxWithheldCents,
    additionalMedicareTaxWithheldCents,
    rrtaCompensationCents,
    rrtaAdditionalMedicareTaxCents,
    rrtaAdditionalMedicareTaxWithheldCents,
    employeeSocialSecurityTaxCents,
    employeeMedicareTaxCents,
    excessSocialSecurityCreditCents,
    employerRefundRequiredForExcessSocialSecurityCents,
    qualifiedTipIncomeCents,
    form4137UnreportedTipIncomeCents,
    form4137MedicareTipsCents,
    form4137PayrollTaxCents,
    form8919WagesCents,
    form8919SocialSecurityTaxCents,
    form8919MedicareTaxCents,
    form8919PayrollTaxCents,
    qualifiedTipDeductionCents,
    grossOvertimeCompensationCents,
    qualifiedOvertimeCompensationCents,
    qualifiedOvertimeDeductionCents,
    scheduleCNetProfitCents,
    selfEmploymentNetEarningsCents,
    selfEmploymentTaxCents,
    halfSelfEmploymentTaxDeductionCents,
    qbiDeductionCents,
    saltDeductionCents,
    standardOrItemizedDeductionCents,
    enhancedSeniorDeductionCents,
    adjustedGrossIncomeCents,
    schedule1ADeductionsCents,
    taxableIncomeBeforeQbiCents,
    taxableIncomeCents,
    regularIncomeTaxBeforeCreditsCents,
    childTaxCreditCents,
    earnedIncomeCreditCents,
    federalIncomeTaxAfterCreditsCents,
    additionalMedicareTaxCents,
    netInvestmentIncomeTaxCents,
    returnTaxCents,
    employeePayrollTaxCents: employeeSocialSecurityTaxCents + employeeMedicareTaxCents + additionalMedicareTaxCents + form4137PayrollTaxCents + form8919PayrollTaxCents,
    totalPaymentsCents,
    balanceDueCents: balanceAfterPaymentsCents === null ? null : maxZero(balanceAfterPaymentsCents),
    refundCents: balanceAfterPaymentsCents === null ? null : maxZero(-balanceAfterPaymentsCents),
  };
  if (annualRules.planningYearOnly) {
    warnings.push('Tax year 2026 is an in-progress planning year. This result is not a filed-return determination and must be reconciled to final 2026 forms and year-end payroll facts.');
  }
  const trace = createTrace(input, outputs, annualRules, warnings, preferentialLine16Worksheet);
  const planningBlockers = annualRules.planningYearOnly
    ? ['Tax year 2026 remains a planning-year result until final 2026 return instructions and complete year-end W-2 facts are available.']
    : [];
  const worksheets: FederalW2WorksheetTrace[] = [
      ...(preferentialLine16Worksheet ? [preferentialLine16Worksheet] : []),
      ...(form4952Worksheet ? [form4952Worksheet] : []),
      ...(form4137Assessment?.recipients.map(createForm4137WorksheetTrace) ?? []),
      ...(annualRules.taxYear === 2024 ? [
        ...(form8919Assessment?.recipients.map(createForm8919WorksheetTrace).filter((trace): trace is FederalW2Form8919WorksheetTrace => trace !== undefined) ?? []),
        createForm8959WorksheetTrace(input, deepFreeze(outputs), annualRules),
      ] : []),
      ...(annualRules.taxYear === 2025 ? [
      ...(combinedTipCandidate ? [combinedTipCandidate] : []),
      createSchedule1AQualifiedOvertimeWorksheetTrace(qualifiedOvertimePhaseout),
      createSchedule1AQualifiedTipsWorksheetTrace(qualifiedTipPhaseout, schedule1ATipEmployerRows),
      ...(form8919Assessment?.recipients.map(createForm8919WorksheetTrace).filter((trace): trace is FederalW2Form8919WorksheetTrace => trace !== undefined) ?? []),
      createForm8959WorksheetTrace(input, deepFreeze(outputs), annualRules),
      ] : []),
      ...(annualRules.taxYear === 2026 ? [
        ...(form8919Assessment?.recipients.map(createForm8919WorksheetTrace).filter((trace): trace is FederalW2Form8919WorksheetTrace => trace !== undefined) ?? []),
        createForm8959WorksheetTrace(input, deepFreeze(outputs), annualRules),
      ] : []),
    ];
  const reviewBlockers = [...planningBlockers, ...line16Blockers];
  return deepFreeze({ status: reviewBlockers.length > 0 ? 'needs_review' : 'supported', outputs: deepFreeze(outputs), blockers: reviewBlockers, warnings, worksheets, trace });
}

/** The evidence assessment is separated from an internal deterministic calculation. */
export function assessFederalW2AccuracySupport(input: FederalW2AccuracyInput): TaxCalculationSupportAssessment {
  const calculation = calculateFederalW2Accuracy(input);
  if (calculation.status === 'unsupported') {
    return { band: 'unsupported', reasons: [...calculation.blockers] };
  }
  if (calculation.status === 'needs_review') {
    return { band: 'needs_review', reasons: [...calculation.blockers] };
  }
  return {
    band: 'limited',
    reasons: [
      'The 2025 W-2 calculation trace is deterministic and source-mapped, but the rule package remains in TAOS review pending independent tax, engineering, and release approvals.',
      ...calculation.warnings,
    ],
  };
}

function outputRecord(outputs: FederalW2AccuracyOutputs): Readonly<Record<string, number>> {
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(outputs)) {
    if (value !== null) result[key] = value;
  }
  return result;
}

/** Adapts the typed W-2 calculation to the generic TAOS scenario runner. */
export const federalW2AccuracyScenarioEngine: TaxScenarioEngine = {
  id: FEDERAL_W2_ACCURACY_ENGINE_ID,
  calculate(scenario: TaxScenario): TaxScenarioCalculation {
    if (!isFederalW2Input(scenario.input)) {
      return {
        status: 'unsupported',
        outputs: {},
        intermediates: {},
        warnings: [],
        unsupportedReasons: ['Scenario input is not a federal W-2 accuracy input object.'],
      };
    }
    if (scenario.taxYear !== scenario.input.taxYear) {
      return {
        status: 'unsupported',
        outputs: {},
        intermediates: {},
        warnings: [],
        unsupportedReasons: ['Scenario tax year does not match the federal W-2 calculation input tax year.'],
      };
    }
    if (scenario.jurisdiction.country !== 'US' || scenario.jurisdiction.stateCode) {
      return {
        status: 'unsupported',
        outputs: {},
        intermediates: {},
        warnings: [],
        unsupportedReasons: ['The W-2 accuracy engine supports U.S. federal scenarios only.'],
      };
    }
    if (scenario.taxpayer.filingStatus !== scenario.input.filingStatus) {
      return {
        status: 'unsupported',
        outputs: {},
        intermediates: {},
        warnings: [],
        unsupportedReasons: ['Scenario taxpayer filing status does not match the W-2 calculation input.'],
      };
    }
    const calculation = calculateFederalW2Accuracy(scenario.input);
    if (calculation.status !== 'supported') {
      return {
        status: 'unsupported',
        outputs: {},
        intermediates: {},
        warnings: [...calculation.warnings],
        unsupportedReasons: [...calculation.blockers],
      };
    }
    return {
      status: 'supported',
      outputs: outputRecord(calculation.outputs),
      intermediates: Object.fromEntries(
        calculation.trace?.intermediateValues
          .filter((value): value is TaxTraceValue & { amountCents: number } => value.amountCents !== undefined)
          .map((value) => [value.key, value.amountCents]) ?? [],
      ),
      trace: calculation.trace,
      warnings: [...calculation.warnings],
      unsupportedReasons: [],
    };
  },
};

export function validateFederalW2RulePackage(): readonly string[] {
  const errors: string[] = [];
  const authorityIds = new Set(FEDERAL_W2_2025_AUTHORITIES.map((authority) => authority.id));
  const ruleIds = new Set<string>();
  for (const definition of FEDERAL_W2_2025_RULES) {
    if (ruleIds.has(definition.id)) errors.push(`Duplicate W-2 rule ID ${definition.id}.`);
    ruleIds.add(definition.id);
    for (const authorityId of definition.authorityIds) {
      if (!authorityIds.has(authorityId)) errors.push(`W-2 rule ${definition.id} references missing authority ${authorityId}.`);
    }
    for (const dependency of definition.dependencies) {
      if (!ruleIds.has(dependency) && !FEDERAL_W2_2025_RULES.some((ruleDefinition) => ruleDefinition.id === dependency)) {
        errors.push(`W-2 rule ${definition.id} references missing dependency ${dependency}.`);
      }
    }
  }
  if (FEDERAL_W2_2025_RULE_PACKAGE.ruleIds.length !== FEDERAL_W2_2025_RULES.length) {
    errors.push('W-2 rule package does not contain every executable W-2 rule.');
  }
  return errors;
}

/** Validates every annual package; the 2025 export remains for compatibility. */
export function validateFederalW2AnnualRulePackages(): readonly string[] {
  const errors: string[] = [];
  const packages: readonly [SupportedFederalW2AccuracyTaxYear, readonly TaxAuthorityCitation[], readonly TaxRuleDefinition[], TaxRulePackageManifest][] = [
    [2024, FEDERAL_W2_2024_AUTHORITIES, FEDERAL_W2_2024_RULES, FEDERAL_W2_2024_RULE_PACKAGE],
    [2025, FEDERAL_W2_2025_AUTHORITIES, FEDERAL_W2_2025_RULES, FEDERAL_W2_2025_RULE_PACKAGE],
    [2026, FEDERAL_W2_2026_AUTHORITIES, FEDERAL_W2_2026_RULES, FEDERAL_W2_2026_RULE_PACKAGE],
  ];
  for (const [taxYear, authorities, rules, rulePackage] of packages) {
    const authorityIds = new Set(authorities.map((authority) => authority.id));
    const ruleIds = new Set(rules.map((definition) => definition.id));
    for (const definition of rules) {
      if (definition.taxYear !== taxYear) errors.push(`W-2 rule ${definition.id} has the wrong tax year.`);
      for (const authorityId of definition.authorityIds) {
        if (!authorityIds.has(authorityId)) errors.push(`W-2 rule ${definition.id} references missing authority ${authorityId}.`);
      }
      for (const dependency of definition.dependencies) {
        if (!ruleIds.has(dependency)) errors.push(`W-2 rule ${definition.id} references missing dependency ${dependency}.`);
      }
    }
    if (rulePackage.ruleIds.length !== rules.length) errors.push(`W-2 ${taxYear} rule package does not contain every executable rule.`);
    if (rulePackage.taxYear !== taxYear) errors.push(`W-2 rule package has the wrong tax year for ${taxYear}.`);

    const visitState = new Map<string, 'visiting' | 'visited'>();
    const visit = (ruleId: string, path: readonly string[]): void => {
      const state = visitState.get(ruleId);
      if (state === 'visited') return;
      if (state === 'visiting') {
        const cycleStart = path.indexOf(ruleId);
        const cyclePath = [...(cycleStart >= 0 ? path.slice(cycleStart) : path), ruleId];
        errors.push(`W-2 ${taxYear} rule dependency cycle: ${cyclePath.join(' -> ')}.`);
        return;
      }
      const definition = rules.find((candidate) => candidate.id === ruleId);
      if (!definition) return;
      visitState.set(ruleId, 'visiting');
      for (const dependency of definition.dependencies) {
        if (ruleIds.has(dependency)) visit(dependency, [...path, ruleId]);
      }
      visitState.set(ruleId, 'visited');
    };
    for (const definition of rules) visit(definition.id, []);
  }
  return errors;
}
