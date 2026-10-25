import { createHash } from 'node:crypto';
import type {
  QualifiedTipEligibilityCriteria,
  QualifiedTipEligibilityDecision,
} from './phase2-qualified-tip-eligibility-contract';
import { assessQualifiedTipEligibility } from './phase2-qualified-tip-eligibility-contract';

export type { QualifiedTipEligibilityCriteria, QualifiedTipEligibilityDecision };
export { QUALIFIED_TIP_ELIGIBILITY_CRITERIA } from './phase2-qualified-tip-eligibility-contract';

export interface PersistedW2QualifiedTipClaimRecord {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year?: number | string;
  readonly recipient: string;
  readonly employer_id: string;
  readonly reporting_status: string;
  readonly corrects_w2_id: string | null;
  readonly box7_social_security_tips_cents: number | string;
  readonly compensation_lines: unknown;
}

export interface W2QualifiedTipLineSnapshot {
  readonly amountCents: number;
  readonly tippedOccupationIsListed: boolean | null;
  readonly supportingStatementAvailable: boolean | null;
}

export interface W2QualifiedTipClaimSnapshot {
  readonly amountCents: number;
  readonly lines: readonly W2QualifiedTipLineSnapshot[];
}

export interface Phase2W2QualifiedTipEligibilityReviewSummary {
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly reviewStatus: 'not_applicable' | 'no_claims' | 'needs_review' | 'current_eligible_candidate' | 'draft_only';
  readonly requiredW2Count: number | null;
  readonly currentEligibleCount: number;
  readonly currentIneligibleCount: number;
  readonly currentNeedsReviewCount: number;
  readonly staleReviewCount: number;
  readonly completeCurrentEligibleSet: boolean;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

function safeCents(value: unknown): number | null {
  const parsed = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value)
      ? Number(value)
      : Number.NaN;
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function nullableBoolean(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

/** Sums the persisted qualified-tip compensation lines without trusting flags as eligibility evidence. */
export function readW2QualifiedTipClaim(value: unknown): W2QualifiedTipClaimSnapshot | null {
  if (!Array.isArray(value) || value.length > 250) return null;
  let amountCents = 0;
  const lines: W2QualifiedTipLineSnapshot[] = [];
  for (const candidate of value) {
    if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) return null;
    const line = candidate as Record<string, unknown>;
    if (typeof line.kind !== 'string') return null;
    if (line.kind === 'qualified_tip') {
      const lineAmount = safeCents(line.amountCents);
      if (lineAmount === null || !Number.isSafeInteger(amountCents + lineAmount)) return null;
      amountCents += lineAmount;
      lines.push({
        amountCents: lineAmount,
        tippedOccupationIsListed: nullableBoolean(line.tippedOccupationIsListed),
        supportingStatementAvailable: nullableBoolean(line.supportingStatementAvailable),
      });
    }
  }
  return { amountCents, lines };
}

/** Fingerprints every saved W-2 fact that scopes an employee qualified-tip adjudication. */
export function phase2W2QualifiedTipFactDigest(input: {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly record: PersistedW2QualifiedTipClaimRecord;
}): string | null {
  const { record } = input;
  const claim = readW2QualifiedTipClaim(record.compensation_lines);
  const box7Cents = safeCents(record.box7_social_security_tips_cents);
  if (!input.taxProfileId.trim() || (input.taxYear !== 2025 && input.taxYear !== 2026)
    || !record.id.trim() || record.tax_profile_id !== input.taxProfileId
    || (record.tax_year !== undefined && Number(record.tax_year) !== input.taxYear)
    || (record.recipient !== 'primary' && record.recipient !== 'spouse')
    || !record.employer_id.trim()
    || (record.reporting_status !== 'original' && record.reporting_status !== 'corrected_replacement')
    || (record.reporting_status === 'original' && record.corrects_w2_id !== null)
    || (record.reporting_status === 'corrected_replacement' && !record.corrects_w2_id)
    || box7Cents === null || !claim || claim.amountCents <= 0) return null;

  return createHash('sha256')
    .update(JSON.stringify([
      'phase2-w2-qualified-tip-fact-v1',
      input.taxProfileId,
      input.taxYear,
      record.id,
      record.recipient,
      record.employer_id,
      record.reporting_status,
      record.corrects_w2_id,
      box7Cents,
      claim.lines,
    ]), 'utf8')
    .digest('hex');
}

/** Digests an independently transcribed qualified-tip amount against one W-2 row. */
export function phase2W2QualifiedTipAmountDigest(input: {
  readonly w2RecordId: string;
  readonly amountCents: number;
}): string | null {
  if (!input.w2RecordId.trim() || !Number.isSafeInteger(input.amountCents) || input.amountCents < 0) return null;
  return createHash('sha256')
    .update(JSON.stringify([
      'phase2-w2-qualified-tip-amount-v1',
      input.w2RecordId,
      input.amountCents,
    ]), 'utf8')
    .digest('hex');
}

export function assessW2QualifiedTipEligibility(input: {
  readonly taxYear: number;
  readonly occupationCode: string | null;
  readonly criteria: QualifiedTipEligibilityCriteria;
}): QualifiedTipEligibilityDecision {
  return assessQualifiedTipEligibility(input);
}

