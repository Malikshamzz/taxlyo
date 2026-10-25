import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createScheduleSEOptionalMethodHistoryUnresolvedFacts,
  scheduleSEActualPriorYearEarningsCents,
  scheduleSENonfarmOptionalMethodUsed,
  scheduleSEOptionalMethodHistoryFactsComplete,
  scheduleSEOptionalMethodHistoryFactsDigest,
  scheduleSEOptionalMethodHistoryFactsSchema,
  SCHEDULE_SE_HISTORY_FORM_AUTHORITIES,
  SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR,
  type OptionalMethodTargetTaxYear,
  type ScheduleSEOptionalMethodHistoryFacts,
} from '@/engines/tax/accuracy/phase3-schedule-se-optional-method-history-contract';
import { saveScheduleSEOptionalMethodHistorySchema } from '@/schemas/phase3-schedule-se-optional-method-history.schemas';
import { assessTaxCalculationSupport } from '@/engines/tax/accuracy/release-gate';

const profileId = '85000000-0000-4000-8000-000000000001';
const sourceSha = 'a'.repeat(64);

function filedFacts(taxYear: OptionalMethodTargetTaxYear = 2025, historyTaxYear = taxYear - 1): ScheduleSEOptionalMethodHistoryFacts {
  const unresolved = createScheduleSEOptionalMethodHistoryUnresolvedFacts({ taxYear, historyTaxYear, recipient: 'primary' });
  const authority = SCHEDULE_SE_HISTORY_FORM_AUTHORITIES[historyTaxYear]!;
  return {
    ...unresolved,
    formAuthorityId: authority.authorityId,
    formAuthoritySha256: authority.sha256,
    scheduleSEFiled: 'filed',
    sourceCoverage: 'schedule_se',
    scheduleSESection: authority.formSectionLayout === 'single_long' ? 'single' : 'long',
    actualNetEarningsLine: authority.formSectionLayout === 'single_long' ? '4a' : '4a',
    actualNetEarningsDollars: 27_705,
    line2Status: 'reported',
  };
}

describe('Schedule SE optional-method history contract', () => {
  it.each(Object.values(SCHEDULE_SE_HISTORY_FORM_AUTHORITIES))('pins tax year $taxYear to its retained IRS form bytes and annual layout', (authority) => {
    const fileName = `f1040sse--${authority.taxYear}.pdf`;
    const bytes = readFileSync(path.resolve(process.cwd(), `docs/accuracy-samples/source-snapshots/${authority.taxYear}/${fileName}`));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(authority.sha256);
    expect(authority.authorityId).toBe(`irs.schedule-se-form.${authority.taxYear}`);
    expect(authority.formSectionLayout).toBe(authority.taxYear < 2021 ? 'short_and_long' : 'single_long');
  });

  it('starts the five-use evidence period at 1990 and creates unresolved year-bound facts', () => {
    const facts = createScheduleSEOptionalMethodHistoryUnresolvedFacts({ taxYear: 2025, historyTaxYear: 1990, recipient: 'primary' });
    expect(facts.historyCoverageStartTaxYear).toBe(SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR);
    expect(facts.formAuthorityId).toBe('irs.schedule-se-form.1990');
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse(facts).success).toBe(true);
    expect(scheduleSEOptionalMethodHistoryFactsComplete(facts)).toBe(false);
    expect(scheduleSEActualPriorYearEarningsCents(facts)).toBeNull();
    expect(scheduleSENonfarmOptionalMethodUsed(facts)).toBeNull();
  });

  it('uses each annual form layout to map short-form line 4 versus long-form line 4a', () => {
    const longForm = filedFacts(2025, 1990);
    expect(longForm.scheduleSESection).toBe('long');
    expect(longForm.actualNetEarningsLine).toBe('4a');
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse(longForm).success).toBe(true);
    const shortForm = {
      ...longForm,
      scheduleSESection: 'short' as const,
      actualNetEarningsLine: '4' as const,
      line2Status: 'blank' as const,
    };
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse(shortForm).success).toBe(true);
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse({ ...shortForm, line2Status: 'skipped' }).success).toBe(false);
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse({ ...longForm, actualNetEarningsLine: '4' }).success).toBe(false);
  });

  it('records actual earnings before optional-method amounts and detects a skipped nonfarm line 2', () => {
    const facts = filedFacts(2025, 2024);
    expect(facts.actualNetEarningsLine).toBe('4a');
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse(facts).success).toBe(true);
    expect(scheduleSEOptionalMethodHistoryFactsComplete(facts)).toBe(true);
    expect(scheduleSEActualPriorYearEarningsCents(facts)).toBe(2_770_500);
    expect(scheduleSENonfarmOptionalMethodUsed(facts)).toBe(false);
    const used = { ...facts, line2Status: 'skipped' as const };
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse(used).success).toBe(true);
    expect(scheduleSENonfarmOptionalMethodUsed(used)).toBe(true);
  });

  it.each([
    { targetYear: 2024 as const, historyYear: 2023 },
    { targetYear: 2025 as const, historyYear: 2024 },
    { targetYear: 2026 as const, historyYear: 2025 },
  ])('supports the exact prior-year source layout for target tax year $targetYear', ({ targetYear, historyYear }) => {
    const facts = filedFacts(targetYear, historyYear);
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse(facts).success).toBe(true);
    expect(scheduleSEActualPriorYearEarningsCents(facts)).toBe(2_770_500);
    expect(facts.formAuthorityId).toBe(`irs.schedule-se-form.${historyYear}`);
  });

  it('rejects whole-dollar values whose cents conversion would lose integer precision', () => {
    const facts = filedFacts();
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse({
      ...facts,
      actualNetEarningsDollars: 90_071_992_547_410,
    }).success).toBe(false);
  });

  it('keeps the history-only path unsupported without a released package and reconciled return lines', () => {
    const support = assessTaxCalculationSupport({
      scenarioCovered: false,
      materialFactsComplete: false,
      allAppliedRulesReleased: false,
      worksheetsComplete: false,
      formLinesReconciled: false,
      deterministicReplayPassed: false,
      reviewRequired: true,
      additionalReasons: ['No approved Schedule SE optional-method release manifest or history-to-calculator adapter exists.'],
    });
    expect(support.band).toBe('unsupported');
    expect(support.reasons).toContain('The taxpayer scenario is outside approved rule-package coverage.');
    expect(support.reasons).toContain('No approved Schedule SE optional-method release manifest or history-to-calculator adapter exists.');
  });

  it('requires complete return coverage for a nonfiled Schedule SE and leaves actual earnings unknown', () => {
    const facts = {
      ...filedFacts(2024, 2022),
      scheduleSEFiled: 'not_filed' as const,
      sourceCoverage: 'complete_return' as const,
      scheduleSESection: 'not_applicable' as const,
      actualNetEarningsLine: 'not_applicable' as const,
      actualNetEarningsDollars: null,
      line2Status: 'not_applicable' as const,
    };
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse(facts).success).toBe(true);
    expect(scheduleSEOptionalMethodHistoryFactsComplete(facts)).toBe(true);
    expect(scheduleSEActualPriorYearEarningsCents(facts)).toBeNull();
    expect(scheduleSENonfarmOptionalMethodUsed(facts)).toBe(false);
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse({ ...facts, sourceCoverage: 'schedule_se' }).success).toBe(false);
  });

  it('rejects wrong annual form authorities and target-year history', () => {
    const facts = filedFacts(2025, 2024);
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse({ ...facts, formAuthoritySha256: 'f'.repeat(64) }).success).toBe(false);
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse({ ...facts, historyTaxYear: 2025 }).success).toBe(false);
  });

  it('requires the documented 1990 evidence start at the save boundary', () => {
    const facts = { ...filedFacts(), historyCoverageStartTaxYear: 1991 };
    const payload = { taxYear: 2025, sourceDocumentId: '85000000-0000-4000-8000-000000000002', sourcePageStart: 1, sourcePageEnd: 2, facts };
    expect(scheduleSEOptionalMethodHistoryFactsSchema.safeParse(facts).success).toBe(false);
    expect(saveScheduleSEOptionalMethodHistorySchema.safeParse(payload).success).toBe(false);
  });

  it('binds the digest to owner, exact source, page range, and the annual facts', () => {
    const facts = filedFacts();
    const base = { taxProfileId: profileId, sourceDocumentSha256: sourceSha, sourcePageStart: 1, sourcePageEnd: 2, facts };
    const digest = scheduleSEOptionalMethodHistoryFactsDigest(base);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(scheduleSEOptionalMethodHistoryFactsDigest({ ...base, sourcePageEnd: 3 })).not.toBe(digest);
    expect(scheduleSEOptionalMethodHistoryFactsDigest({ ...base, taxProfileId: `${profileId.slice(0, -1)}2` })).not.toBe(digest);
    expect(scheduleSEOptionalMethodHistoryFactsDigest({ ...base, sourceDocumentSha256: 'b'.repeat(64) })).not.toBe(digest);
    expect(scheduleSEOptionalMethodHistoryFactsDigest({ ...base, facts: { ...facts, historyTaxYear: 2023 } })).not.toBe(digest);
  });
});
