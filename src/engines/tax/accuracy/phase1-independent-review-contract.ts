import { createHash } from 'node:crypto';
import {
  qualifyingChildKidnappingFactsSchema,
  qualifyingChildOtherClaimantsSchema,
  qualifyingChildSection152eFactsSchema,
  qualifyingChildTemporaryAbsencePeriodsSchema,
} from '@/schemas/profile.schemas';

export type Phase1ReviewFieldType = 'date' | 'boolean' | 'integer' | 'enum' | 'json';

export interface Phase1ReviewFieldDefinition {
  readonly field: string;
  readonly label: string;
  readonly type: Phase1ReviewFieldType;
  readonly options?: readonly string[];
  readonly unit?: 'cents' | 'nights' | 'months';
}

const relationshipOptions = [
  'spouse', 'son', 'daughter', 'stepson', 'stepdaughter', 'foster_child', 'sibling', 'parent',
  'grandparent', 'grandchild', 'niece', 'nephew', 'uncle', 'aunt', 'other_relative', 'none_of_above',
] as const;

export const PHASE1_INDEPENDENT_REVIEW_FIELDS: readonly Phase1ReviewFieldDefinition[] = [
  { field: 'relationship', label: 'Relationship to taxpayer', type: 'enum', options: relationshipOptions },
  { field: 'date_of_birth', label: 'Date of birth', type: 'date' },
  { field: 'tax_citizenship_status', label: 'Citizenship or residency status', type: 'enum', options: ['us_citizen', 'us_national', 'resident_alien', 'nonresident_alien', 'unknown'] },
  { field: 'tax_is_blind', label: 'Blindness reported for tax purposes', type: 'boolean' },
  { field: 'date_of_death', label: 'Date of death', type: 'date' },
  { field: 'was_alive_at_tax_year_end', label: 'Was alive at tax-year end', type: 'boolean' },
  { field: 'qualifying_child_residency_exception', label: 'Qualifying-child residency exception', type: 'enum', options: ['none', 'adoption_or_foster_placement', 'required_birth_hospital_stay', 'temporary_absence', 'kidnapping', 'divorced_or_separated_parents'] },
  { field: 'qualifying_child_placement_type', label: 'Adoption or foster placement type', type: 'enum', options: ['lawful_adoption', 'eligible_foster'] },
  { field: 'qualifying_child_placement_date', label: 'Placement date', type: 'date' },
  { field: 'residency_nights_since_placement', label: 'Taxpayer-home nights since placement', type: 'integer', unit: 'nights' },
  { field: 'qualifying_child_required_hospital_stay', label: 'Required post-birth hospital stay', type: 'boolean' },
  { field: 'qualifying_child_hospital_first_night', label: 'First hospital night', type: 'date' },
  { field: 'qualifying_child_first_night_home_after_hospital', label: 'First night home after hospital', type: 'date' },
  { field: 'qualifying_child_hospital_nights_with_taxpayer', label: 'Hospital nights in taxpayer’s company', type: 'integer', unit: 'nights' },
  { field: 'qualifying_child_would_have_resided_but_for_hospitalization', label: 'Would have resided with taxpayer but for hospitalization', type: 'boolean' },
  { field: 'qualifying_child_temporary_absence_periods', label: 'Temporary-absence periods', type: 'json' },
  { field: 'qualifying_child_kidnapping_facts', label: 'Kidnapping facts', type: 'json' },
  { field: 'qualifying_child_tiebreaker_nights_with_taxpayer', label: 'Nights for qualifying-child tiebreaker', type: 'integer', unit: 'nights' },
  { field: 'qualifying_child_other_claimants_inventory_complete', label: 'Competing-claimant inventory complete', type: 'boolean' },
  { field: 'qualifying_child_other_claimants', label: 'Competing-claimant schedule', type: 'json' },
  { field: 'is_taxpayer_biological_or_adoptive_parent', label: 'Taxpayer is biological or adoptive parent', type: 'boolean' },
  { field: 'is_spouse_biological_or_adoptive_parent', label: 'Spouse is biological or adoptive parent', type: 'boolean' },
  { field: 'residency_nights_with_taxpayer', label: 'Nights with taxpayer', type: 'integer', unit: 'nights' },
  { field: 'full_time_student_months', label: 'Full-time student months', type: 'integer', unit: 'months' },
  { field: 'is_permanently_and_totally_disabled', label: 'Permanently and totally disabled', type: 'boolean' },
  { field: 'gross_income_cents', label: 'Gross income', type: 'integer', unit: 'cents' },
  { field: 'total_support_cents', label: 'Total support', type: 'integer', unit: 'cents' },
  { field: 'support_provided_by_taxpayer_cents', label: 'Support provided by taxpayer', type: 'integer', unit: 'cents' },
  { field: 'support_provided_by_member_cents', label: 'Support provided by household member', type: 'integer', unit: 'cents' },
  { field: 'filed_joint_return', label: 'Filed a joint return', type: 'boolean' },
  { field: 'joint_return_only_for_refund', label: 'Joint return was only to claim a refund', type: 'boolean' },
  { field: 'relationship_valid_under_local_law', label: 'Relationship valid under local law', type: 'boolean' },
  { field: 'is_qualifying_child_of_another_taxpayer', label: 'Qualifying child of another taxpayer', type: 'boolean' },
  { field: 'is_designated_claimant_under_multiple_support_agreement', label: 'Designated claimant under a multiple-support agreement', type: 'boolean' },
  { field: 'qualifying_child_section152e_facts', label: 'IRC §152(e) facts', type: 'json' },
] as const;

export type Phase1IndependentReviewField = (typeof PHASE1_INDEPENDENT_REVIEW_FIELDS)[number]['field'];
export type Phase1IndependentReviewValue = string | number | boolean | null;
export type Phase1IndependentReviewOutcome =
  | 'reviewer_matches_source'
  | 'reviewer_conflicts_with_source'
  | 'reviewer_unable_to_reconcile';

export interface Phase1IndependentSourceReviewSummary {
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly currentHouseholdMemberCount: number | null;
  readonly linkedHouseholdSourceCount: number | null;
  readonly currentComparisonCount: number | null;
  readonly currentMatchCount: number | null;
  readonly currentConflictCount: number | null;
  readonly currentUnreconciledCount: number | null;
  readonly staleComparisonCount: number | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

const fieldByName = new Map(PHASE1_INDEPENDENT_REVIEW_FIELDS.map((definition) => [definition.field, definition]));

function validIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function getPhase1IndependentReviewField(field: string): Phase1ReviewFieldDefinition | null {
  return fieldByName.get(field) ?? null;
}

function schemaForJsonReviewField(field: string) {
  switch (field) {
    case 'qualifying_child_temporary_absence_periods':
      return qualifyingChildTemporaryAbsencePeriodsSchema;
    case 'qualifying_child_kidnapping_facts':
      return qualifyingChildKidnappingFactsSchema;
    case 'qualifying_child_other_claimants':
      return qualifyingChildOtherClaimantsSchema;
    case 'qualifying_child_section152e_facts':
      return qualifyingChildSection152eFactsSchema;
    default:
      return null;
  }
}

function stableJson(value: unknown): string | null {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') return Number.isFinite(value) ? JSON.stringify(value) : null;
  if (Array.isArray(value)) {
    const entries = value.map(stableJson);
    return entries.some((entry) => entry === null) ? null : '[' + entries.join(',') + ']';
  }
  if (typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const entries = Object.keys(record).sort().map((key) => {
    const encoded = stableJson(record[key]);
    return encoded === null ? null : JSON.stringify(key) + ':' + encoded;
  });
  return entries.some((entry) => entry === null) ? null : '{' + entries.join(',') + '}';
}

function canonicalJsonReviewValue(field: string, value: unknown): string | null {
  if (value === null) return 'null';
  if (field === 'qualifying_child_other_claimants') {
    const parsed = qualifyingChildOtherClaimantsSchema.safeParse(value);
    if (!parsed.success) return null;
    // Local claimant IDs are profile-row keys, not facts read from the source.
    const canonicalValue = parsed.data.map((claimant) => {
      const normalized: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(claimant)) {
        if (key !== 'claimantId') normalized[key] = entry;
      }
      return normalized;
    });
    const encoded = stableJson(canonicalValue);
    return encoded === null ? null : 'json:' + encoded;
  }
  const schema = schemaForJsonReviewField(field);
  if (!schema) return null;
  const parsed = schema.safeParse(value);
  if (!parsed.success) return null;
  const canonicalValue: unknown = parsed.data;
  const encoded = stableJson(canonicalValue);
  return encoded === null ? null : 'json:' + encoded;
}

/** Redacts non-tax row keys before displaying a structured package to a reviewer. */
export function phase1ReviewValueForPresentation(field: string, value: unknown): unknown {
  if (value === null) return null;
  if (field === 'qualifying_child_other_claimants' && Array.isArray(value)) {
    const parsed = qualifyingChildOtherClaimantsSchema.safeParse(value);
    if (!parsed.success) return undefined;
    return parsed.data.map((claimant, index) => {
      const presented: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(claimant)) {
        if (key !== 'claimantId') presented[key] = entry;
      }
      return { ...presented, claimantId: 'claimant-' + (index + 1) };
    });
  }
  const schema = schemaForJsonReviewField(field);
  if (schema) {
    const parsed = schema.safeParse(value);
    return parsed.success ? parsed.data : undefined;
  }
  return value;
}

export function canonicalPhase1ReviewValue(
  field: string,
  value: unknown,
): string | null {
  const definition = getPhase1IndependentReviewField(field);
  if (!definition) return null;
  if (value === null) return 'null';

  if (definition.type === 'boolean') {
    return typeof value === 'boolean' ? `boolean:${value ? 'true' : 'false'}` : null;
  }
  if (definition.type === 'date') {
    return typeof value === 'string' && validIsoDate(value) ? `date:${value}` : null;
  }
  if (definition.type === 'integer') {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return null;
    if (definition.unit === 'months' && value > 12) return null;
    if (definition.unit === 'nights' && value > 366) return null;
    return `${definition.unit}:${value}`;
  }
  if (definition.type === 'json') return canonicalJsonReviewValue(field, value);
  return typeof value === 'string' && definition.options?.includes(value)
    ? `enum:${value}`
    : null;
}

/** Hashes one reported household field. A digest detects edits; it does not prove accuracy. */
export function phase1ReportedValueDigest(args: {
  readonly householdMemberId: string;
  readonly sourceField: string;
  readonly value: unknown;
}): string | null {
  if (!args.householdMemberId.trim()) return null;
  const canonical = canonicalPhase1ReviewValue(args.sourceField, args.value);
  if (canonical === null) return null;
  return createHash('sha256')
    .update(JSON.stringify(['phase1-independent-household-field-v1', args.householdMemberId, args.sourceField, canonical]), 'utf8')
    .digest('hex');
}
