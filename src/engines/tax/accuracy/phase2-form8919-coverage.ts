import type { FamilyFilingStatus } from './family-status';
import {
  federalForm8919RecipientFactsSchema,
  type FederalForm8919RecipientFacts,
} from '@/schemas/federal-form-8919.schemas';

export interface Phase2Form8919CoverageSummary {
  readonly loadStatus: 'loaded' | 'unavailable' | 'not_applicable';
  readonly recipientStatusCount: number | null;
  readonly filedRecipientCount: number | null;
  readonly employerLineCount: number | null;
  readonly invalidRecordCount: number | null;
  readonly calculationPermitted: false;
  readonly blockers: readonly string[];
}

export function form8919CoverageBlockers(
  facts: readonly FederalForm8919RecipientFacts[],
  invalidRecordCount: number,
  filingStatus: FamilyFilingStatus | undefined,
  taxYear: 2024 | 2025 | 2026 = 2025,
): readonly string[] {
  const blockers: string[] = [];
  if (invalidRecordCount > 0) blockers.push('Persisted Form 8919 facts are malformed; no Phase 2 calculation was produced.');
  if (!filingStatus) {
    blockers.push('Resolve the filing status before confirming the applicable Form 8919 filed/not-filed recipients.');
    if (!facts.some((record) => record.recipient === 'primary')) {
      blockers.push(`Persisted ${taxYear} Form 8919 filed/not-filed status is unresolved for primary.`);
    }
    return blockers;
  }
  const requiredRecipients: readonly ('primary' | 'spouse')[] = filingStatus === 'married_jointly'
    ? ['primary', 'spouse']
    : ['primary'];
  for (const recipient of requiredRecipients) {
    if (!facts.some((record) => record.recipient === recipient)) {
      blockers.push(`Persisted ${taxYear} Form 8919 filed/not-filed status is unresolved for ${recipient}.`);
    }
  }
  const spouseFacts = facts.find((record) => record.recipient === 'spouse');
  if (filingStatus !== 'married_jointly' && spouseFacts?.filingStatus === 'filed') {
    blockers.push('A non-joint federal return cannot include spouse Form 8919 wages; model that spouse on a separate return.');
  }
  return blockers;
}

export function assessPersistedPhase2Form8919Coverage(input: {
  readonly taxYear: number;
  readonly taxProfileId: string;
  readonly filingStatus?: FamilyFilingStatus;
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly rows: readonly Record<string, unknown>[];
}): Phase2Form8919CoverageSummary {
  if (input.taxYear !== 2024 && input.taxYear !== 2025 && input.taxYear !== 2026) {
    return {
      loadStatus: 'not_applicable',
      recipientStatusCount: 0,
      filedRecipientCount: 0,
      employerLineCount: 0,
      invalidRecordCount: 0,
      calculationPermitted: false,
      blockers: input.rows.length > 0
        ? [`Persisted Form 8919 facts are outside the 2024–2026 contract for tax year ${input.taxYear}.`]
        : [],
    };
  }
  if (input.loadStatus === 'unavailable') {
    return {
      loadStatus: 'unavailable',
      recipientStatusCount: null,
      filedRecipientCount: null,
      employerLineCount: null,
      invalidRecordCount: null,
      calculationPermitted: false,
      blockers: [`Persisted ${input.taxYear} Form 8919 recipient facts could not be loaded; filing status and wage treatment remain unresolved.`],
    };
  }

  const facts: FederalForm8919RecipientFacts[] = [];
  let invalidRecordCount = 0;
  const seenRecipients = new Set<string>();
  for (const row of input.rows) {
    if (row.tax_profile_id !== input.taxProfileId
      || Number(row.tax_year) !== input.taxYear
      || (row.recipient !== 'primary' && row.recipient !== 'spouse')
      || seenRecipients.has(String(row.recipient))) {
      invalidRecordCount += 1;
      continue;
    }
    seenRecipients.add(row.recipient);
    const parsed = federalForm8919RecipientFactsSchema.safeParse({
      recipient: row.recipient,
      filingStatus: row.filing_status,
      dataSource: row.data_source,
      employers: row.employers,
    });
    if (!parsed.success) {
      invalidRecordCount += 1;
      continue;
    }
    facts.push(parsed.data);
  }

  const blockers = [...form8919CoverageBlockers(facts, invalidRecordCount, input.filingStatus, input.taxYear as 2024 | 2025 | 2026)];
  if (input.taxYear === 2026) {
    blockers.push('2026 Form 8919 source forms are early-release IRS drafts; saved facts remain provisional and calculation permission stays false.');
  }
  for (const fact of facts) {
    if (fact.dataSource === 'estimated') {
      blockers.push(`Estimated Form 8919 facts for ${fact.recipient} cannot support a wage or payroll-tax calculation.`);
    }
  }
  if (facts.some(({ filingStatus }) => filingStatus === 'filed')) {
    blockers.push('Form 8919 line and reason-code facts remain taxpayer claims; source comparison does not determine worker status, IRS agreement, legal classification, or tax treatment.');
  }

  return {
    loadStatus: 'loaded',
    recipientStatusCount: facts.length,
    filedRecipientCount: facts.filter(({ filingStatus }) => filingStatus === 'filed').length,
    employerLineCount: facts.reduce((total, fact) => total + fact.employers.length, 0),
    invalidRecordCount,
    calculationPermitted: false,
    blockers: [...new Set(blockers)],
  };
}
