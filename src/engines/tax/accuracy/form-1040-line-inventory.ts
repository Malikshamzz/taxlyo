import { getFederalReturnLineDependencies } from './form-1040-line-dependencies';

/**
 * This is a year-specific dependency map, not a calculation graph. All line
 * entries remain unreconciled until a released, source-complete worksheet
 * path supplies the amount and trace. The 2026 form is an early-release draft.
 */
export const FORM_1040_2024_SOURCE = {
  id: 'irs.form-1040.2024',
  title: 'Form 1040, U.S. Individual Income Tax Return (2024)',
  url: 'https://www.irs.gov/pub/irs-prior/f1040--2024.pdf',
  pages: [1, 2],
  sourceStatus: 'final_form',
  sourceEvidenceStatus: 'verified_snapshot',
  contentSha256: '0a7a54354283044cb41373c6faabfa50955d44bdf91b4b76fa1ca2bf13f6d718',
  immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2024/f1040--2024.pdf',
} as const;

export const FORM_1040_2025_SOURCE = {
  id: 'irs.form-1040.2025',
  title: 'Form 1040, U.S. Individual Income Tax Return (2025)',
  url: 'https://www.irs.gov/pub/irs-prior/f1040--2025.pdf',
  pages: [1, 2],
  sourceStatus: 'final_form',
  sourceEvidenceStatus: 'verified_snapshot',
  contentSha256: '3d31c226df0d189ced80e039d01cf0f8820c1019681a0f0ca6264de277b7e982',
  immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2025/f1040--2025.pdf',
} as const;

export const FORM_1040_2026_DRAFT_SOURCE = {
  id: 'irs.form-1040.2026-draft',
  title: 'Draft Form 1040, U.S. Individual Income Tax Return (2026) — not for filing',
  url: 'https://www.irs.gov/pub/irs-dft/f1040--dft.pdf',
  pages: [2, 3],
  sourceStatus: 'early_release_draft',
  sourceEvidenceStatus: 'verified_snapshot',
  contentSha256: 'e044e765ace334c76bda7910bd3193fc813c7789d06340124359b885c98d58d0',
  immutableSnapshotRef: 'docs/accuracy-samples/source-snapshots/2026/f1040--2026-draft.pdf',
} as const;

export const FORM_1040_2024_NON_AMOUNT_LINE_SLOTS = [
  { line: '30', label: 'Reserved for future use' },
] as const;

export type FederalReturnLineAuthority =
  | typeof FORM_1040_2024_SOURCE
  | typeof FORM_1040_2025_SOURCE
  | typeof FORM_1040_2026_DRAFT_SOURCE;

export type FederalReturnPhase = 1 | 2 | 3 | 4 | 5 | 6;

export interface FederalReturnLineDefinition {
  readonly line: string;
  readonly label: string;
  readonly inputs: readonly string[];
  readonly phaseDependencies: readonly FederalReturnPhase[];
  /** Narrow rules exist, but no complete source-to-Form-1040 path is released. */
  readonly existingEvidence: 'narrow_review_only' | 'no_released_line_path';
}

export interface FederalReturnLineInventoryEntry extends FederalReturnLineDefinition {
  readonly form1040LineDependencies: readonly string[];
  readonly dependencyMappingStatus: 'mapped' | 'missing';
  readonly status: 'not_reconciled';
}

const FORM_1040_2025_LINES: readonly FederalReturnLineDefinition[] = [
  { line: '1a', label: 'W-2 wages, tips, and other compensation', inputs: ['Forms W-2, box 1'], phaseDependencies: [2], existingEvidence: 'narrow_review_only' },
  { line: '1b', label: 'Household employee wages not reported on Form W-2', inputs: ['Household employee wage records'], phaseDependencies: [2], existingEvidence: 'no_released_line_path' },
  { line: '1c', label: 'Tip income not reported on line 1a', inputs: ['Form 4137, line 4; other unreported tip facts'], phaseDependencies: [2], existingEvidence: 'narrow_review_only' },
  { line: '1d', label: 'Medicaid waiver payments not reported on Form W-2', inputs: ['Medicaid waiver payment records; Schedule 1 instructions'], phaseDependencies: [2, 3], existingEvidence: 'no_released_line_path' },
  { line: '1e', label: 'Taxable dependent care benefits', inputs: ['Form 2441, line 26'], phaseDependencies: [1, 2, 6], existingEvidence: 'no_released_line_path' },
  { line: '1f', label: 'Employer-provided adoption benefits', inputs: ['Form 8839, line 31; Form W-2, box 12'], phaseDependencies: [2, 6], existingEvidence: 'no_released_line_path' },
  { line: '1g', label: 'Wages from Form 8919', inputs: ['Form 8919, line 6'], phaseDependencies: [2], existingEvidence: 'narrow_review_only' },
  { line: '1h', label: 'Other earned income', inputs: ['Tax-year-specific earned-income source forms and elections'], phaseDependencies: [2, 3, 4], existingEvidence: 'no_released_line_path' },
  { line: '1i', label: 'Nontaxable combat pay election', inputs: ['Combat pay source facts; EITC election'], phaseDependencies: [2, 6], existingEvidence: 'no_released_line_path' },
  { line: '1z', label: 'Total lines 1a through 1h', inputs: ['Form 1040 lines 1a-1h'], phaseDependencies: [2, 3, 4, 6], existingEvidence: 'no_released_line_path' },
  { line: '2a', label: 'Tax-exempt interest', inputs: ['Forms 1099-INT and other interest statements'], phaseDependencies: [2], existingEvidence: 'no_released_line_path' },
  { line: '2b', label: 'Taxable interest', inputs: ['Forms 1099-INT; Schedule B when required'], phaseDependencies: [2], existingEvidence: 'no_released_line_path' },
  { line: '3a', label: 'Qualified dividends', inputs: ['Forms 1099-DIV; qualified-dividend worksheet'], phaseDependencies: [2, 6], existingEvidence: 'no_released_line_path' },
  { line: '3b', label: 'Ordinary dividends', inputs: ['Forms 1099-DIV; Schedule B when required'], phaseDependencies: [2], existingEvidence: 'no_released_line_path' },
  { line: '4a', label: 'IRA distributions', inputs: ['Forms 1099-R; IRA distribution facts'], phaseDependencies: [2, 4], existingEvidence: 'no_released_line_path' },
  { line: '4b', label: 'Taxable IRA distributions', inputs: ['Form 8606 or other applicable IRA worksheet'], phaseDependencies: [2, 4], existingEvidence: 'no_released_line_path' },
  { line: '5a', label: 'Pensions and annuities', inputs: ['Forms 1099-R; pension and annuity facts'], phaseDependencies: [2], existingEvidence: 'no_released_line_path' },
  { line: '5b', label: 'Taxable pensions and annuities', inputs: ['Simplified Method or other applicable taxable-amount worksheet'], phaseDependencies: [2], existingEvidence: 'no_released_line_path' },
  { line: '6a', label: 'Social security benefits', inputs: ['Form SSA-1099'], phaseDependencies: [2], existingEvidence: 'no_released_line_path' },
  { line: '6b', label: 'Taxable social security benefits', inputs: ['Social Security Benefits Worksheet'], phaseDependencies: [2, 4, 5], existingEvidence: 'no_released_line_path' },
  { line: '7a', label: 'Capital gain or loss', inputs: ['Schedule D; Forms 8949 and capital-gain source statements'], phaseDependencies: [2, 5], existingEvidence: 'no_released_line_path' },
  { line: '8', label: 'Additional income from Schedule 1', inputs: ['Schedule 1, line 10; supporting schedules'], phaseDependencies: [2, 3, 4], existingEvidence: 'no_released_line_path' },
  { line: '9', label: 'Total income', inputs: ['Form 1040 lines 1z, 2b, 3b, 4b, 5b, 6b, 7a, and 8'], phaseDependencies: [2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '10', label: 'Adjustments to income from Schedule 1', inputs: ['Schedule 1, line 26'], phaseDependencies: [3, 4], existingEvidence: 'no_released_line_path' },
  { line: '11a', label: 'Adjusted gross income', inputs: ['Form 1040 lines 9 and 10'], phaseDependencies: [2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '11b', label: 'Adjusted gross income carried to page 2', inputs: ['Form 1040 line 11a'], phaseDependencies: [2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '12e', label: 'Standard deduction or itemized deductions', inputs: ['Standard deduction worksheet or Schedule A'], phaseDependencies: [1, 2, 4, 5], existingEvidence: 'no_released_line_path' },
  { line: '13a', label: 'Qualified business income deduction', inputs: ['Form 8995 or Form 8995-A'], phaseDependencies: [1, 2, 3, 4, 5], existingEvidence: 'no_released_line_path' },
  { line: '13b', label: 'Additional deductions from Schedule 1-A', inputs: ['Schedule 1-A, line 38'], phaseDependencies: [1, 2, 4], existingEvidence: 'no_released_line_path' },
  { line: '14', label: 'Total deductions', inputs: ['Form 1040 lines 12e, 13a, and 13b'], phaseDependencies: [1, 2, 3, 4, 5], existingEvidence: 'no_released_line_path' },
  { line: '15', label: 'Taxable income', inputs: ['Form 1040 lines 11b and 14'], phaseDependencies: [1, 2, 3, 4, 5], existingEvidence: 'no_released_line_path' },
  { line: '16', label: 'Tax', inputs: ['Tax table or tax computation worksheet; qualified-dividend and capital-gain worksheets'], phaseDependencies: [1, 2, 3, 4, 5], existingEvidence: 'narrow_review_only' },
  { line: '17', label: 'Alternative minimum tax and excess advance premium tax credit repayment', inputs: ['Schedule 2, line 3'], phaseDependencies: [2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '18', label: 'Tax before credits', inputs: ['Form 1040 lines 16 and 17'], phaseDependencies: [1, 2, 3, 4, 5], existingEvidence: 'no_released_line_path' },
  { line: '19', label: 'Child tax credit or credit for other dependents', inputs: ['Schedule 8812'], phaseDependencies: [1, 2, 6], existingEvidence: 'narrow_review_only' },
  { line: '20', label: 'Nonrefundable credits from Schedule 3', inputs: ['Schedule 3, line 8'], phaseDependencies: [1, 2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '21', label: 'Total nonrefundable credits', inputs: ['Form 1040 lines 19 and 20'], phaseDependencies: [1, 2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '22', label: 'Tax after nonrefundable credits', inputs: ['Form 1040 lines 18 and 21'], phaseDependencies: [1, 2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '23', label: 'Other taxes, including self-employment tax', inputs: ['Schedule 2, line 21; supporting tax forms'], phaseDependencies: [2, 3, 4, 5], existingEvidence: 'narrow_review_only' },
  { line: '24', label: 'Total tax', inputs: ['Form 1040 lines 22 and 23'], phaseDependencies: [1, 2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '25a', label: 'Federal income tax withheld from Forms W-2', inputs: ['Forms W-2, box 2'], phaseDependencies: [2], existingEvidence: 'narrow_review_only' },
  { line: '25b', label: 'Federal income tax withheld from Forms 1099', inputs: ['Forms 1099 with federal withholding'], phaseDependencies: [2], existingEvidence: 'no_released_line_path' },
  { line: '25c', label: 'Federal income tax withheld from other forms', inputs: ['Other withholding statements and tax forms'], phaseDependencies: [2], existingEvidence: 'no_released_line_path' },
  { line: '25d', label: 'Total federal income tax withheld', inputs: ['Form 1040 lines 25a through 25c'], phaseDependencies: [2], existingEvidence: 'no_released_line_path' },
  { line: '26', label: 'Estimated tax payments and prior-year amount applied', inputs: ['Estimated payment ledger; prior-year return election'], phaseDependencies: [2], existingEvidence: 'no_released_line_path' },
  { line: '27a', label: 'Earned income credit', inputs: ['EIC worksheet and EITC table'], phaseDependencies: [1, 2, 3, 4, 6], existingEvidence: 'narrow_review_only' },
  { line: '28', label: 'Additional child tax credit', inputs: ['Schedule 8812'], phaseDependencies: [1, 2, 6], existingEvidence: 'narrow_review_only' },
  { line: '29', label: 'Refundable American opportunity credit', inputs: ['Form 8863, line 8'], phaseDependencies: [1, 2, 6], existingEvidence: 'narrow_review_only' },
  { line: '30', label: 'Refundable adoption credit', inputs: ['Form 8839, line 13'], phaseDependencies: [1, 2, 6], existingEvidence: 'no_released_line_path' },
  { line: '31', label: 'Other payments and refundable credits from Schedule 3', inputs: ['Schedule 3, line 15'], phaseDependencies: [1, 2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '32', label: 'Total other payments and refundable credits', inputs: ['Form 1040 lines 27a, 28, 29, 30, and 31'], phaseDependencies: [1, 2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '33', label: 'Total payments', inputs: ['Form 1040 lines 25d, 26, and 32'], phaseDependencies: [1, 2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '34', label: 'Overpayment', inputs: ['Form 1040 lines 33 and 24'], phaseDependencies: [1, 2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '35a', label: 'Refund amount requested', inputs: ['Form 1040 line 34; taxpayer refund election'], phaseDependencies: [1, 2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '36', label: 'Amount applied to next-year estimated tax', inputs: ['Form 1040 line 34; taxpayer application election'], phaseDependencies: [1, 2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '37', label: 'Amount owed', inputs: ['Form 1040 lines 24 and 33'], phaseDependencies: [1, 2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
  { line: '38', label: 'Estimated tax penalty', inputs: ['Form 2210 or applicable penalty method'], phaseDependencies: [2, 3, 4, 5, 6], existingEvidence: 'no_released_line_path' },
] as const;

const FORM_1040_2024_LINES: readonly FederalReturnLineDefinition[] = FORM_1040_2025_LINES.flatMap((line) => {
  switch (line.line) {
    case '7a':
      return [{ ...line, line: '7', label: 'Capital gain or loss', inputs: ['Schedule D; Forms 8949 and capital-gain source statements'] }];
    case '11a':
      return [{ ...line, line: '11', label: 'Adjusted gross income', inputs: ['Form 1040 lines 9 and 10'] }];
    case '11b':
    case '13b':
    case '30':
      return [];
    case '12e':
      return [{ ...line, line: '12', label: 'Standard deduction or itemized deductions', inputs: ['Standard deduction worksheet or Schedule A'] }];
    case '13a':
      return [{ ...line, line: '13', label: 'Qualified business income deduction', inputs: ['Form 8995 or Form 8995-A'] }];
    case '1f':
      return [{ ...line, inputs: ['Form 8839, line 29; Form W-2, box 12'] }];
    case '7':
      return [{ ...line, label: 'Capital gain or (loss)' }];
    case '27a':
      return [{ ...line, line: '27', label: 'Earned income credit', inputs: ['EIC worksheet and EITC table'] }];
    case '14':
      return [{ ...line, inputs: ['Form 1040 lines 12 and 13'] }];
    case '15':
      return [{ ...line, inputs: ['Form 1040 lines 11 and 14'] }];
    case '32':
      return [{ ...line, inputs: ['Form 1040 lines 27, 28, 29, and 31'] }];
    default:
      return [line];
  }
});

const FORM_1040_2026_DRAFT_LINES: readonly FederalReturnLineDefinition[] = FORM_1040_2025_LINES.flatMap((line) => {
  switch (line.line) {
    case '12e':
      return [
        line,
        {
          line: '12f',
          label: 'Charitable contribution deduction for non-itemizers',
          inputs: ['Form 1040 instructions; charitable contribution source facts'],
          phaseDependencies: [5],
          existingEvidence: 'no_released_line_path',
        },
      ];
    case '13a':
      return [{
        ...line,
        label: 'Additional deductions from Schedule 1-A',
        inputs: ['Schedule 1-A, line 44'],
        phaseDependencies: [1, 2, 4],
        existingEvidence: 'no_released_line_path',
      }];
    case '13b':
      return [{
        ...line,
        label: 'Qualified business income deduction',
        inputs: ['Form 8995 or Form 8995-A'],
        phaseDependencies: [1, 2, 3, 4, 5],
      }];
    case '1f':
      return [{ ...line, inputs: ['Form 8839, line 31; Form W-2, box 12'] }];
    case '14':
      return [{ ...line, inputs: ['Form 1040 lines 12e, 12f, 13a, and 13b'] }];
    case '23':
      return [{ ...line, label: 'Additional taxes, including self-employment tax', inputs: ['Schedule 2, line 21; supporting tax forms'] }];
    case '24':
      return [
        {
          ...line,
          line: '24a',
          label: 'Add lines 22 and 23. This is your total tax',
          inputs: ['Form 1040 lines 22 and 23'],
        },
        {
          line: '24b',
          label: 'Enter amount from Form 1062, line 15',
          inputs: ['Form 1062, line 15; qualified farmland sale election'],
          phaseDependencies: [2, 3, 5],
          existingEvidence: 'no_released_line_path',
        },
        {
          ...line,
          line: '24c',
          label: 'Add lines 24a and 24b',
          inputs: ['Form 1040 lines 24a and 24b'],
        },
      ];
    case '32':
      return [
        {
          ...line,
          line: '32a',
          label: 'Add lines 27a, 28, 29, 30, and 31',
          inputs: ['Form 1040 lines 27a, 28, 29, 30, and 31'],
        },
        {
          line: '32b',
          label: 'Federal public benefit amount from Schedule 3-A',
          inputs: ['Schedule 3-A, line 6; federal public-benefit eligibility determination'],
          phaseDependencies: [1, 6],
          existingEvidence: 'no_released_line_path',
        },
        {
          ...line,
          line: '32c',
          label: 'Subtract line 32b from line 32a',
          inputs: ['Form 1040 lines 32a and 32b'],
        },
      ];
    case '33':
      return [{ ...line, inputs: ['Form 1040 lines 25d, 26, and 32c'] }];
    case '34':
      return [{ ...line, inputs: ['Form 1040 lines 33 and 24c'] }];
    case '37':
      return [{ ...line, inputs: ['Form 1040 lines 24c and 33'] }];
    default:
      return [line];
  }
});

export interface FederalReturnLineInventory {
  readonly contractVersion: 'form-1040-line-inventory-v3';
  readonly taxYear: number;
  readonly status: 'not_released' | 'draft_only' | 'unsupported_year';
  readonly calculationPermitted: false;
  readonly authority: FederalReturnLineAuthority | null;
  readonly lineCount: number;
  readonly unreconciledLineCount: number;
  readonly lines: readonly FederalReturnLineInventoryEntry[];
  /** Numbered Form 1040 slots excluded because the tax-year form does not define an amount there. */
  readonly excludedNonAmountLineSlots: readonly { readonly line: string; readonly label: string }[];
  readonly blockers: readonly string[];
}

export function createFederalReturnLineInventory(taxYear: number): FederalReturnLineInventory {
  const annualInventory = taxYear === 2024
    ? { authority: FORM_1040_2024_SOURCE, lines: FORM_1040_2024_LINES }
    : taxYear === 2025
      ? { authority: FORM_1040_2025_SOURCE, lines: FORM_1040_2025_LINES }
      : taxYear === 2026
        ? { authority: FORM_1040_2026_DRAFT_SOURCE, lines: FORM_1040_2026_DRAFT_LINES }
        : null;
  if (!annualInventory) {
    return {
      contractVersion: 'form-1040-line-inventory-v3',
      taxYear,
      status: 'unsupported_year',
      calculationPermitted: false,
      authority: null,
      lineCount: 0,
      unreconciledLineCount: 0,
      lines: [],
      excludedNonAmountLineSlots: [],
      blockers: [`No Form 1040 line inventory is registered for tax year ${taxYear}.`],
    };
  }

  const isDraft = annualInventory.authority.sourceStatus === 'early_release_draft';
  return {
    contractVersion: 'form-1040-line-inventory-v3',
    taxYear,
    status: isDraft ? 'draft_only' : 'not_released',
    calculationPermitted: false,
    authority: annualInventory.authority,
    lineCount: annualInventory.lines.length,
    unreconciledLineCount: annualInventory.lines.length,
    lines: annualInventory.lines.map((line) => {
      const form1040LineDependencies = getFederalReturnLineDependencies(taxYear, line.line);
      return {
        ...line,
        form1040LineDependencies: form1040LineDependencies ?? [],
        dependencyMappingStatus: form1040LineDependencies === null ? 'missing' as const : 'mapped' as const,
        status: 'not_reconciled' as const,
      };
    }),
    excludedNonAmountLineSlots: taxYear === 2024 ? FORM_1040_2024_NON_AMOUNT_LINE_SLOTS : [],
    blockers: [
      ...(isDraft ? ['The 2026 Form 1040 is an early-release IRS draft and must not be filed; final 2026 forms and instructions are not available.'] : []),
      `The ${taxYear} Form 1040 amount lines and same-form dependency order are inventoried, but no released calculation graph supplies source-complete values and line-level traces.`,
      'Existing narrow rules and source comparisons remain review-only; no amount is calculated or permitted by this inventory.',
    ],
  };
}

export const FORM_1040_2024_AMOUNT_LINE_IDS: readonly string[] = FORM_1040_2024_LINES.map(({ line }) => line);
export const FORM_1040_2025_AMOUNT_LINE_IDS: readonly string[] = FORM_1040_2025_LINES.map(({ line }) => line);
export const FORM_1040_2026_DRAFT_AMOUNT_LINE_IDS: readonly string[] = FORM_1040_2026_DRAFT_LINES.map(({ line }) => line);
