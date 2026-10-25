import type { Json } from '@/types/database';
import type { FederalFamilyFacts } from './family-status';
import { inspectPhase6Form1095AReport } from './phase6-form-1095a-reported-facts';

export const CANONICAL_FEDERAL_RETURN_FACTS_VERSION = 'canonical-federal-return-facts-v4' as const;

export type CanonicalFactValue =
  | { readonly state: 'reported_needs_review'; readonly value: Json }
  | { readonly state: 'zero_unconfirmed'; readonly value: 0; readonly unit: 'cents' | 'count' }
  | { readonly state: 'not_applicable_needs_review'; readonly value: string }
  | { readonly state: 'unknown'; readonly reason: string };

export interface CanonicalFederalSourceRecord {
  readonly phase: 1 | 2 | 3 | 4 | 5 | 6;
  readonly sourceTable: string;
  readonly sourceRecordId: string;
  readonly taxProfileId: string | null;
  readonly taxYear: number | null;
  readonly taxYearBasis: 'requested_profile' | 'income_source' | 'business_parent' | 'source_row' | 'unresolved';
  readonly recipient: 'primary' | 'spouse' | 'return_level' | 'unknown';
  readonly businessId: string | null;
  readonly reviewStatus: 'reported_needs_review';
  readonly sourceDataKind: string | null;
  readonly sourceArtifact: {
    readonly status: 'missing' | 'reference_only' | 'linked_needs_review';
    readonly references: readonly { readonly field: string; readonly value: string }[];
    readonly documentId: string | null;
    readonly sha256: string | null;
    readonly pageLocator: string | null;
    readonly verifiedAt: null;
    readonly verifiedBy: null;
    readonly linkedDocuments: readonly CanonicalReturnSourceArtifact[];
  };
  readonly correction: {
    readonly correctsRecordId: string | null;
    readonly supersedesRecordId: string | null;
    readonly claimKey: string | null;
  };
  readonly fields: Readonly<Record<string, CanonicalFactValue>>;
}

export interface CanonicalFederalCollectionCoverage {
  readonly phase: 1 | 2 | 3 | 4 | 5 | 6;
  readonly sourceTable: string;
  readonly status: 'loaded' | 'unavailable' | 'not_applicable';
  readonly recordCount: number | null;
  /** An empty result is unresolved coverage, never proof of no taxable activity. */
  readonly emptyMeaning: 'unresolved_no_activity_or_missing_record' | 'not_applicable_for_tax_year';
}

export interface CanonicalReturnSourceArtifact {
  readonly sourceArtifactId: string;
  readonly sourceTable: string;
  readonly sourceRecordId: string;
  readonly documentId: string;
  readonly sourceKind: string;
  readonly pageLocator: string | null;
  readonly sha256: string;
  readonly reviewStatus: 'uploaded_needs_review';
}

export interface CanonicalFederalReturnFacts {
  readonly contractVersion: typeof CANONICAL_FEDERAL_RETURN_FACTS_VERSION;
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly status: 'reported_needs_review';
  readonly calculationPermitted: false;
  readonly calculationInputValuesUsed: false;
  readonly records: readonly CanonicalFederalSourceRecord[];
  readonly collections: readonly CanonicalFederalCollectionCoverage[];
  /** Return-level uploads; these are not yet bound to individual fact rows. */
  readonly sourceArtifacts: readonly CanonicalReturnSourceArtifact[];
  readonly diagnostics: {
    readonly recordCount: number;
    readonly unknownFieldCount: number;
    readonly unconfirmedZeroCount: number;
    readonly linkedSourceArtifactCount: number | null;
    readonly verifiedFactCount: 0;
  };
  readonly blockers: readonly string[];
}

export interface CanonicalPhase345Sources {
  readonly loadStatus: 'loaded' | 'unavailable';
  readonly recordsByTable: Readonly<Record<string, readonly unknown[]>>;
}

export type CanonicalPhase3ReportedStatements = Readonly<Record<string, readonly unknown[] | null>>;

export interface CanonicalFederalReturnFactsInput {
  readonly taxProfileId: string;
  readonly taxYear: number;
  readonly familyFacts: FederalFamilyFacts;
  readonly familyResolution: {
    readonly status: string;
    readonly filingStatus?: string;
    readonly blockers: readonly string[];
  };
  /** Sanitized facts from the owner-scoped profile adapter; names and metadata are excluded. */
  readonly persistedProfileFacts?: unknown;
  readonly profileFactBlockers?: readonly string[];
  readonly w2Records: readonly unknown[];
  readonly w2IncomeSources: readonly unknown[];
  readonly form4137Records: readonly unknown[];
  readonly form8919Records: readonly unknown[];
  /** 2025 supported / 2026 draft-only Schedule 1-A Part I addbacks are return-level facts. */
  readonly schedule1AMagiFacts?: readonly unknown[];
  /** Year-scoped Schedule F, Schedule SE, Schedule 1 Part I, and history statements. Null marks an unavailable table read. */
  readonly phase3ReportedStatements?: CanonicalPhase3ReportedStatements;
  readonly phase345: CanonicalPhase345Sources;
  readonly phase6Claims: readonly unknown[];
  readonly sourceArtifacts?: {
    readonly loadStatus: 'loaded' | 'unavailable';
    readonly records: readonly unknown[];
    readonly blockers?: readonly string[];
  };
  readonly ownerUserId?: string;
}

const PHASE345_TABLE_PHASE: Readonly<Record<string, 3 | 4 | 5>> = {
  tax_businesses: 3,
  tax_1099_forms: 3,
  tax_business_receipts: 3,
  tax_business_expenses: 3,
  tax_business_vehicles: 3,
  tax_business_home_offices: 3,
  tax_business_assets: 3,
  tax_ira_contributions: 4,
  tax_hsa_contributions: 4,
  tax_student_loan_interest: 4,
  tax_self_employed_insurance: 4,
  tax_self_employed_retirement: 4,
  tax_educator_expenses: 4,
  tax_other_adjustments: 4,
  tax_medical_expenses: 5,
  tax_salt_facts: 5,
  tax_mortgage_interest: 5,
  tax_charitable_contributions: 5,
  tax_casualty_losses: 5,
  tax_investment_interest: 5,
  tax_other_itemized_deductions: 5,
  tax_itemized_return_facts: 5,
};

const PHASE345_TABLES = Object.keys(PHASE345_TABLE_PHASE);
const SOURCE_ARTIFACT_KINDS = new Set([
  'taxpayer_identity', 'w2', 'w2_qualified_tip', '1099', 'schedule_c', 'adjustment',
  'itemized_deduction', 'federal_credit', 'form_8919', 'other',
  'form_4137_qualified_tip', 'form_4137_employer_identity',
  'schedule1a_magi', 'schedule1a_business_tips',
  'schedule_f', 'schedule_se', 'schedule1_part_i', 'schedule_se_optional_method_history',
]);
const PHASE3_REPORTED_STATEMENT_TABLES = [
  'tax_phase3_schedule_f_reported_facts',
  'tax_phase3_schedule_se_reported_facts',
  'tax_phase3_schedule1_part_i_reported_facts',
  'tax_phase3_schedule_se_optional_method_history',
] as const;
const SOURCE_ARTIFACT_TABLES = new Set([
  'personal_profiles', 'filing_profiles', 'household_members', 'income_sources',
  'business_profiles', 'asset_records', 'investment_accounts', 'rental_properties',
  'deduction_preferences', 'special_tax_situations', 'tax_w2_records', 'tax_businesses',
  ...PHASE345_TABLES,
  'tax_federal_credit_claim_inventory',
  'tax_form_4137_recipient_facts',
  'tax_form_8919_recipient_facts',
  'tax_phase2_schedule1a_magi_facts',
  'tax_phase2_schedule1a_2026_magi_facts',
  ...PHASE3_REPORTED_STATEMENT_TABLES,
]);

const PHASE3_REPORTED_STATEMENT_LABELS: Readonly<Record<typeof PHASE3_REPORTED_STATEMENT_TABLES[number], string>> = {
  tax_phase3_schedule_f_reported_facts: 'Schedule F',
  tax_phase3_schedule_se_reported_facts: 'Schedule SE',
  tax_phase3_schedule1_part_i_reported_facts: 'Schedule 1 Part I',
  tax_phase3_schedule_se_optional_method_history: 'Schedule SE optional-method history',
};

function sourceArtifactKindMatchesScope(sourceKind: string, sourceTable: string, taxYear: number): boolean {
  switch (sourceKind) {
    case 'w2_qualified_tip':
      return (taxYear === 2025 || taxYear === 2026) && sourceTable === 'tax_w2_records';
    case 'form_4137_qualified_tip':
      return (taxYear === 2025 || taxYear === 2026) && sourceTable === 'tax_form_4137_recipient_facts';
    case 'form_4137_employer_identity':
      return (taxYear === 2024 || taxYear === 2025 || taxYear === 2026)
        && sourceTable === 'tax_form_4137_recipient_facts';
    case 'schedule1a_business_tips':
      return (taxYear === 2025 || taxYear === 2026)
        && (sourceTable === 'tax_businesses' || sourceTable === 'tax_1099_forms');
    case 'schedule1a_magi':
      return (taxYear === 2025 && sourceTable === 'tax_phase2_schedule1a_magi_facts')
        || (taxYear === 2026 && sourceTable === 'tax_phase2_schedule1a_2026_magi_facts');
    case 'schedule_f':
      return (taxYear === 2024 || taxYear === 2025 || taxYear === 2026)
        && sourceTable === 'tax_phase3_schedule_f_reported_facts';
    case 'schedule_se':
      return (taxYear === 2024 || taxYear === 2025 || taxYear === 2026)
        && sourceTable === 'tax_phase3_schedule_se_reported_facts';
    case 'schedule1_part_i':
      return (taxYear === 2024 || taxYear === 2025 || taxYear === 2026)
        && sourceTable === 'tax_phase3_schedule1_part_i_reported_facts';
    case 'schedule_se_optional_method_history':
      return (taxYear === 2024 || taxYear === 2025 || taxYear === 2026)
        && sourceTable === 'tax_phase3_schedule_se_optional_method_history';
    default:
      return true;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asSafeJson(value: unknown, depth = 0): Json | undefined {
  if (depth > 12) return undefined;
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (Array.isArray(value)) {
    const entries = value.map((entry) => asSafeJson(entry, depth + 1));
    return entries.every((entry) => entry !== undefined) ? entries as Json[] : undefined;
  }
  if (isRecord(value)) {
    const entries = Object.entries(value).map(([key, entry]) => [key, asSafeJson(entry, depth + 1)] as const);
    if (entries.some(([, entry]) => entry === undefined)) return undefined;
    return Object.fromEntries(entries) as Json;
  }
  return undefined;
}

function canonicalizeField(name: string, value: unknown): CanonicalFactValue {
  if (value === null || value === undefined) {
    return { state: 'unknown', reason: 'The persisted source field is null or absent.' };
  }

  if (name.endsWith('_cents') || name.endsWith('Cents')) {
    const cents = readSafeCents(value);
    if (cents === null || cents < 0) {
      return { state: 'unknown', reason: 'The persisted cent value is not a safe non-negative integer.' };
    }
    if (cents === 0) return { state: 'zero_unconfirmed', value: 0, unit: 'cents' };
    return { state: 'reported_needs_review', value: cents };
  }

  if (typeof value === 'number' && value === 0) {
    return { state: 'zero_unconfirmed', value: 0, unit: 'count' };
  }
  if (typeof value === 'string' && ['not_required', 'not_applicable'].includes(value.toLowerCase())) {
    return { state: 'not_applicable_needs_review', value };
  }

  const json = asSafeJson(value);
  return json === undefined
    ? { state: 'unknown', reason: 'The persisted value is outside the canonical JSON contract.' }
    : { state: 'reported_needs_review', value: json };
}

function addCanonicalField(
  fields: Record<string, CanonicalFactValue>,
  path: string,
  value: unknown,
  depth = 0,
): void {
  if (depth > 12) {
    fields[path] = { state: 'unknown', reason: 'The persisted value exceeds the canonical nesting limit.' };
    return;
  }
  if (value === null || value === undefined) {
    fields[path] = { state: 'unknown', reason: 'The persisted source field is null or absent.' };
    return;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      fields[path] = { state: 'unknown', reason: 'The persisted collection is empty; absence is not a confirmed zero or not-applicable fact.' };
      return;
    }
    value.forEach((entry, index) => addCanonicalField(fields, `${path}[${index}]`, entry, depth + 1));
    return;
  }
  if (isRecord(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) {
      fields[path] = { state: 'unknown', reason: 'The persisted object is empty and does not establish the underlying facts.' };
      return;
    }
    for (const [childName, childValue] of entries) {
      addCanonicalField(fields, `${path}.${childName}`, childValue, depth + 1);
    }
    return;
  }
  fields[path] = canonicalizeField(path, value);
}

function normalizeReferenceFields(row: Record<string, unknown>): readonly { field: string; value: string }[] {
  const fieldReferences = Object.entries(row)
    .filter(([field, value]) => field.endsWith('_reference') && typeof value === 'string' && value.trim().length > 0)
    .map(([field, value]) => ({ field, value: (value as string).trim() }));
  const sourceDocumentReferences = [
    'source_document_id',
    'source_document_sha256',
    'source_page_start',
    'source_page_end',
  ].flatMap((field) => {
    const value = row[field];
    return typeof value === 'string' && value.trim().length > 0
      ? [{ field, value: value.trim() }]
      : typeof value === 'number' && Number.isSafeInteger(value)
        ? [{ field, value: String(value) }]
        : [];
  });
  return [...fieldReferences, ...sourceDocumentReferences];
}

function recordFromRow(args: {
  phase: 1 | 2 | 3 | 4 | 5 | 6;
  sourceTable: string;
  row: Record<string, unknown>;
  requestedProfileId: string;
  year: number | null;
  yearBasis: CanonicalFederalSourceRecord['taxYearBasis'];
  recipient?: CanonicalFederalSourceRecord['recipient'];
}): CanonicalFederalSourceRecord | null {
  const id = args.row.id;
  if (typeof id !== 'string' || id.length === 0) return null;
  const fields: Record<string, CanonicalFactValue> = {};
  for (const [field, value] of Object.entries(args.row)) {
    if (field === 'id' || field === 'tax_profile_id' || field === 'tax_year') continue;
    if (args.sourceTable === 'tax_phase2_schedule1a_magi_facts'
      && field.endsWith('_cents')
      && value === 0) {
      // This table has NULL defaults, so a persisted zero is an explicit
      // taxpayer-reported value rather than an indistinguishable DB default.
      fields[field] = { state: 'reported_needs_review', value: 0 };
      continue;
    }
    addCanonicalField(fields, field, value);
  }
  const references = normalizeReferenceFields(args.row);
  const correctsRecordId = typeof args.row.corrects_w2_id === 'string'
    ? args.row.corrects_w2_id
    : typeof args.row.corrects_form_id === 'string' ? args.row.corrects_form_id : null;
  const supersedesRecordId = typeof args.row.supersedes_id === 'string' ? args.row.supersedes_id : null;
  return {
    phase: args.phase,
    sourceTable: args.sourceTable,
    sourceRecordId: id,
    taxProfileId: typeof args.row.tax_profile_id === 'string' ? args.row.tax_profile_id : args.requestedProfileId,
    taxYear: args.year,
    taxYearBasis: args.yearBasis,
    recipient: args.recipient ?? (args.row.recipient === 'primary' || args.row.recipient === 'spouse'
      ? args.row.recipient
      : args.phase === 6 ? 'return_level' : 'unknown'),
    businessId: typeof args.row.business_id === 'string' ? args.row.business_id : null,
    reviewStatus: 'reported_needs_review',
    sourceDataKind: typeof args.row.data_source === 'string' ? args.row.data_source : null,
    sourceArtifact: {
      status: references.length === 0 ? 'missing' : 'reference_only',
      references,
      documentId: null,
      sha256: null,
      pageLocator: null,
      verifiedAt: null,
      verifiedBy: null,
      linkedDocuments: [],
    },
    correction: {
      correctsRecordId,
      supersedesRecordId,
      claimKey: typeof args.row.claim_key === 'string' ? args.row.claim_key : null,
    },
    fields,
  };
}

function addOwnerYearBlocker(
  blockers: string[],
  table: string,
  row: Record<string, unknown>,
  taxProfileId: string,
  taxYear: number,
): void {
  if (row.tax_profile_id !== taxProfileId) {
    blockers.push(`${table} contains a row outside the requested owner-scoped tax profile.`);
  }
  if (row.tax_year !== undefined && row.tax_year !== null && Number(row.tax_year) !== taxYear) {
    blockers.push(`${table} contains a row outside requested tax year ${taxYear}.`);
  }
}

function readSafeCents(value: unknown): number | null {
  if (typeof value === 'string' && !/^\d+$/.test(value)) return null;
  const cents = typeof value === 'number' || typeof value === 'string' ? Number(value) : Number.NaN;
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
}

function validateW2CorrectionLinks(rows: readonly Record<string, unknown>[], blockers: string[]): void {
  const byId = new Map(rows.filter((row) => typeof row.id === 'string').map((row) => [String(row.id), row]));
  const replacementsByOriginal = new Map<string, number>();
  for (const row of rows) {
    const status = row.reporting_status;
    const originalId = typeof row.corrects_w2_id === 'string' ? row.corrects_w2_id : null;
    if (status === 'original' && originalId) blockers.push('An original Form W-2 row unexpectedly references a replaced W-2.');
    if (status === 'corrected_replacement') {
      if (!originalId) {
        blockers.push('A corrected Form W-2 row has no original record link.');
        continue;
      }
      const original = byId.get(originalId);
      if (!original || original.reporting_status !== 'original') {
        blockers.push('A corrected Form W-2 row does not reference an original Form W-2 in this return.');
        continue;
      }
      if (original.recipient !== row.recipient || original.employer_id !== row.employer_id
        || original.employment_relationship_id !== row.employment_relationship_id) {
        blockers.push('A corrected Form W-2 row changes the original recipient, employer, or employment relationship.');
      }
      replacementsByOriginal.set(originalId, (replacementsByOriginal.get(originalId) ?? 0) + 1);
    }
  }
  if ([...replacementsByOriginal.values()].some((count) => count > 1)) {
    blockers.push('A Form W-2 original has multiple corrected replacement records.');
  }
}

function validatePhase6RevisionLinks(rows: readonly Record<string, unknown>[], blockers: string[]): void {
  const byId = new Map(rows.filter((row) => typeof row.id === 'string').map((row) => [String(row.id), row]));
  const successors = new Map<string, string>();
  for (const row of rows) {
    if (row.fact_status !== 'reported_needs_review') {
      blockers.push('A Phase 6 claim has a status other than the database-enforced reported_needs_review state.');
    }
    if (typeof row.supersedes_id !== 'string') continue;
    const prior = byId.get(row.supersedes_id);
    if (!prior || prior.claim_key !== row.claim_key || prior.credit_family !== row.credit_family) {
      blockers.push('A Phase 6 revision does not link to a prior claim in the same claim family and revision chain.');
      continue;
    }
    successors.set(row.supersedes_id, String(row.id));
  }
  for (const startId of successors.keys()) {
    const seen = new Set<string>();
    let cursor: string | undefined = startId;
    while (cursor) {
      if (seen.has(cursor)) {
        blockers.push('A Phase 6 claim revision chain contains a cycle.');
        break;
      }
      seen.add(cursor);
      cursor = successors.get(cursor);
    }
  }
}

/**
 * Creates the internal, year-scoped fact boundary from owner-filtered persisted
 * rows. It preserves evidence links and correction relationships but never
 * upgrades an input to verified or permits calculations.
 */
export function buildCanonicalFederalReturnFacts(
  input: CanonicalFederalReturnFactsInput,
): CanonicalFederalReturnFacts {
  const blockers: string[] = [
    'Canonical return facts are an internal review contract; no persisted value is authorized for tax calculation.',
    'Linked source documents establish file identity and row association only; extracted values still require fact-level review and source-form reconciliation.',
  ];
  if (input.familyFacts.taxYear !== input.taxYear) {
    blockers.push(`Phase 1 family facts are for tax year ${input.familyFacts.taxYear}, not requested tax year ${input.taxYear}.`);
  }
  blockers.push(...input.familyResolution.blockers);
  blockers.push(...(input.profileFactBlockers ?? []));
  blockers.push(...(input.sourceArtifacts?.blockers ?? []));

  const sourceArtifactCandidates: CanonicalReturnSourceArtifact[] = [];
  if (!input.sourceArtifacts || input.sourceArtifacts.loadStatus === 'unavailable') {
    blockers.push('Tax-year source-artifact coverage is unavailable for this return preflight.');
  } else if (input.sourceArtifacts.records.length === 0) {
    blockers.push('No tax source artifacts are linked to persisted fact rows in this return.');
  }
  for (const rawArtifact of input.sourceArtifacts?.records ?? []) {
    if (!isRecord(rawArtifact)) {
      blockers.push('A return source-artifact row is not a valid record object.');
      continue;
    }
    const id = rawArtifact.id;
    const documentId = rawArtifact.document_id;
    const sourceTable = rawArtifact.source_record_table;
    const sourceRecordId = rawArtifact.source_record_id;
    const sha256 = rawArtifact.sha256_at_link;
    const checksum = rawArtifact.document_checksum_sha256;
    const valid = typeof id === 'string'
      && typeof documentId === 'string'
      && rawArtifact.tax_profile_id === input.taxProfileId
      && Number(rawArtifact.tax_year) === input.taxYear
      && (input.ownerUserId === undefined || rawArtifact.document_owner_user_id === input.ownerUserId)
      && typeof sourceTable === 'string'
      && SOURCE_ARTIFACT_TABLES.has(sourceTable)
      && typeof sourceRecordId === 'string'
      && typeof rawArtifact.source_kind === 'string'
      && SOURCE_ARTIFACT_KINDS.has(rawArtifact.source_kind)
      && sourceArtifactKindMatchesScope(rawArtifact.source_kind, sourceTable, input.taxYear)
      && rawArtifact.evidence_status === 'uploaded_needs_review'
      && typeof sha256 === 'string'
      && /^[0-9a-f]{64}$/.test(sha256)
      && checksum === sha256;
    if (!valid) {
      blockers.push('A return source-artifact link has an invalid owner, year, kind, review status, or document hash match.');
      continue;
    }
    sourceArtifactCandidates.push({
      sourceArtifactId: id,
      sourceTable,
      sourceRecordId,
      documentId,
      sourceKind: String(rawArtifact.source_kind),
      pageLocator: typeof rawArtifact.page_locator === 'string' ? rawArtifact.page_locator : null,
      sha256,
      reviewStatus: 'uploaded_needs_review',
    });
  }

  const records: CanonicalFederalSourceRecord[] = [];
  const collections: CanonicalFederalCollectionCoverage[] = [];
  const emptyLoadedCollectionCount = new Map<number, number>();
  const coverage = (
    phase: CanonicalFederalCollectionCoverage['phase'],
    sourceTable: string,
    status: CanonicalFederalCollectionCoverage['status'],
    count: number | null,
  ) => collections.push({
    phase,
    sourceTable,
    status,
    recordCount: count,
    emptyMeaning: status === 'not_applicable'
      ? 'not_applicable_for_tax_year'
      : 'unresolved_no_activity_or_missing_record',
  });

  const profileFactsProvided = input.persistedProfileFacts !== undefined && input.persistedProfileFacts !== null;
  const profileFactsObject = isRecord(input.persistedProfileFacts) ? input.persistedProfileFacts : {};
  if (!profileFactsProvided) {
    blockers.push('Owner-scoped persisted profile facts were not provided to the canonical return review.');
  } else if (!isRecord(input.persistedProfileFacts)) {
    blockers.push('Owner-scoped persisted profile facts are not a record object and could not be assembled.');
  }
  const familyRow: Record<string, unknown> = {
    id: `${input.taxProfileId}:family`,
    tax_profile_id: input.taxProfileId,
    tax_year: input.taxYear,
    family_facts: input.familyFacts,
    family_resolution_status: input.familyResolution.status,
    filing_status: input.familyResolution.filingStatus ?? null,
  };
  const familyRecord = recordFromRow({
    phase: 1,
    sourceTable: 'profile_family_facts',
    row: familyRow,
    requestedProfileId: input.taxProfileId,
    year: input.taxYear,
    yearBasis: 'requested_profile',
  });
  if (familyRecord) records.push(familyRecord);
  coverage(1, 'profile_family_facts', 'loaded', 1);

  const profileIncomeSources: Record<string, unknown>[] = [];
  if (Array.isArray(profileFactsObject.incomeSources)) {
    for (const source of profileFactsObject.incomeSources as unknown[]) {
      if (isRecord(source)) profileIncomeSources.push(source);
    }
  }
  const profileIncomeSourcesById = new Map(profileIncomeSources
    .filter((source): source is Record<string, unknown> & { id: string } => typeof source.id === 'string')
    .map((source) => [source.id, source]));
  const detailedW2IncomeSourceIds = new Set(input.w2Records
    .filter(isRecord)
    .map((row) => row.income_source_id)
    .filter((id): id is string => typeof id === 'string'));

  const addProfileRows = (
    phase: 1 | 3 | 4 | 5 | 6,
    table: string,
    values: readonly unknown[],
  ) => {
    for (const value of values) {
      if (!isRecord(value) || typeof value.id !== 'string') {
        blockers.push(`${table} profile facts are missing a stable persisted source row identifier.`);
        continue;
      }
      const record = recordFromRow({
        phase,
        sourceTable: table,
        row: { ...value, tax_profile_id: input.taxProfileId, tax_year: input.taxYear },
        requestedProfileId: input.taxProfileId,
        year: input.taxYear,
        yearBasis: 'requested_profile',
      });
      if (record) records.push(record);
    }
  };
  const profileRows: ReadonlyArray<{ phase: 1 | 3 | 4 | 5 | 6; table: string; values: readonly unknown[] }> = [
    { phase: 1, table: 'personal_profiles', values: profileFactsObject.personal ? [profileFactsObject.personal] : [] },
    { phase: 1, table: 'filing_profiles', values: profileFactsObject.filing ? [profileFactsObject.filing] : [] },
    { phase: 1, table: 'household_members', values: Array.isArray(profileFactsObject.household) ? profileFactsObject.household : [] },
    { phase: 3, table: 'business_profiles', values: Array.isArray(profileFactsObject.businesses) ? profileFactsObject.businesses : [] },
    { phase: 3, table: 'asset_records', values: Array.isArray(profileFactsObject.assets) ? profileFactsObject.assets : [] },
    { phase: 3, table: 'investment_accounts', values: Array.isArray(profileFactsObject.investments) ? profileFactsObject.investments : [] },
    { phase: 3, table: 'rental_properties', values: Array.isArray(profileFactsObject.rentals) ? profileFactsObject.rentals : [] },
    { phase: 4, table: 'deduction_preferences', values: profileFactsObject.deductions ? [profileFactsObject.deductions] : [] },
    { phase: 5, table: 'deduction_preferences', values: profileFactsObject.deductions ? [profileFactsObject.deductions] : [] },
    { phase: 6, table: 'special_tax_situations', values: profileFactsObject.specialSituations ? [profileFactsObject.specialSituations] : [] },
  ];
  for (const rowSet of profileRows) addProfileRows(rowSet.phase, rowSet.table, rowSet.values);
  for (const incomeSourceId of detailedW2IncomeSourceIds) {
    if (!profileIncomeSourcesById.has(incomeSourceId)) {
      blockers.push('A detailed Form W-2 income-source link is absent from the canonical profile income inventory.');
    }
  }
  const incomeTypesWithoutFormAdapter = new Set<string>();
  for (const [index, source] of profileIncomeSources.entries()) {
    const sourceId = typeof source.id === 'string' && source.id.length > 0 ? source.id : `unknown-${index + 1}`;
    const sourceType = typeof source.incomeType === 'string' ? source.incomeType : 'unknown';
    const earnedYear = source.taxYearEarned === null || source.taxYearEarned === undefined
      ? null
      : Number(source.taxYearEarned);
    const profileIncomeRow: Record<string, unknown> = {
      ...source,
      id: sourceId,
      tax_profile_id: input.taxProfileId,
      tax_year: earnedYear,
      income_type: sourceType,
      amount_cents: source.amountCents,
      federal_tax_withheld_cents: source.federalTaxWithheldCents,
      state_tax_withheld_cents: source.stateTaxWithheldCents,
      data_source: source.dataSource,
    };
    if (typeof source.id !== 'string') blockers.push('A persisted profile income source has no stable record identifier.');
    if (!Number.isSafeInteger(earnedYear)) {
      blockers.push('A persisted profile income source does not establish a valid tax year.');
    } else if (earnedYear !== input.taxYear) {
      blockers.push(`A persisted profile income source is for tax year ${earnedYear}, not requested tax year ${input.taxYear}.`);
    }
    if (sourceType === 'w2') {
      if (typeof source.id !== 'string' || !detailedW2IncomeSourceIds.has(source.id)) {
        blockers.push('A profile W-2 income source has no linked detailed Form W-2 record.');
      }
    } else {
      incomeTypesWithoutFormAdapter.add(sourceType);
    }
    const record = recordFromRow({
      phase: 2,
      sourceTable: 'income_sources',
      row: profileIncomeRow,
      requestedProfileId: input.taxProfileId,
      year: Number.isSafeInteger(earnedYear) ? earnedYear : null,
      yearBasis: Number.isSafeInteger(earnedYear) ? 'source_row' : 'unresolved',
    });
    if (record) records.push(record);
  }
  if (incomeTypesWithoutFormAdapter.size > 0) {
    blockers.push(`Profile income classification(s) ${[...incomeTypesWithoutFormAdapter].sort().join(', ')} lack a reconciled source-form adapter in the six-phase return assembly.`);
  }
  coverage(2, 'profile_income_sources', 'loaded', profileIncomeSources.length);

  const incomeSourcesById = new Map<string, Record<string, unknown>>();
  for (const raw of input.w2IncomeSources) {
    if (isRecord(raw) && typeof raw.id === 'string') incomeSourcesById.set(raw.id, raw);
  }
  const w2Rows = input.w2Records.filter(isRecord);
  validateW2CorrectionLinks(w2Rows, blockers);
  for (const row of w2Rows) {
    addOwnerYearBlocker(blockers, 'tax_w2_records', row, input.taxProfileId, input.taxYear);
    const incomeSourceId = typeof row.income_source_id === 'string' ? row.income_source_id : null;
    const incomeSource = incomeSourceId ? incomeSourcesById.get(incomeSourceId) : undefined;
    if (!incomeSource) {
      blockers.push('A persisted Form W-2 has no visible owner-scoped income-source row for year reconciliation.');
    } else {
      addOwnerYearBlocker(blockers, 'income_sources', incomeSource, input.taxProfileId, input.taxYear);
      if (Number(incomeSource.tax_year_earned) !== input.taxYear) {
        blockers.push(`A Form W-2 income-source row does not match requested tax year ${input.taxYear}.`);
      }
      const box1 = readSafeCents(row.box1_federal_taxable_wages_cents);
      const box2 = readSafeCents(row.box2_federal_income_tax_withheld_cents);
      const incomeAmount = readSafeCents(incomeSource.amount_cents);
      const incomeWithholding = readSafeCents(incomeSource.federal_tax_withheld_cents);
      if (box1 === null || incomeAmount === null || box1 !== incomeAmount) {
        blockers.push('A Form W-2 box 1 amount does not reconcile to its linked profile income-source amount.');
      }
      if (box2 === null || incomeWithholding === null || box2 !== incomeWithholding) {
        blockers.push('A Form W-2 box 2 withholding amount does not reconcile to its linked profile income-source withholding.');
      }
    }
    const profileIncomeSource = incomeSourceId ? profileIncomeSourcesById.get(incomeSourceId) : undefined;
    if (!profileIncomeSource) {
      blockers.push('A persisted Form W-2 is not present in the selected profile income-source ledger.');
    } else if (profileIncomeSource.incomeType !== 'w2') {
      blockers.push('A detailed Form W-2 links to a profile income source that is not classified as wages.');
    }
    const record = recordFromRow({
      phase: 2,
      sourceTable: 'tax_w2_records',
      row,
      requestedProfileId: input.taxProfileId,
      year: incomeSource ? Number(incomeSource.tax_year_earned) : null,
      yearBasis: incomeSource ? 'income_source' : 'unresolved',
    });
    if (record) records.push(record);
    else blockers.push('A persisted Form W-2 row has no stable record identifier.');
  }
  if (input.w2Records.some((row) => !isRecord(row))) blockers.push('A persisted Form W-2 row is not a valid record object.');
  coverage(2, 'tax_w2_records', 'loaded', w2Rows.length);
  coverage(2, 'income_sources_for_w2_records', 'loaded', incomeSourcesById.size);

  const form4137Rows = input.form4137Records.filter(isRecord);
  const seenForm4137Recipients = new Set<string>();
  for (const row of form4137Rows) {
    addOwnerYearBlocker(blockers, 'tax_form_4137_recipient_facts', row, input.taxProfileId, input.taxYear);
    const recipient = row.recipient;
    if (recipient !== 'primary' && recipient !== 'spouse') {
      blockers.push('A persisted Form 4137 record has an unsupported recipient.');
    } else if (seenForm4137Recipients.has(recipient)) {
      blockers.push(`Persisted Form 4137 facts contain duplicate ${recipient} recipient records.`);
    } else {
      seenForm4137Recipients.add(recipient);
    }
    if (input.taxYear !== 2024 && input.taxYear !== 2025 && input.taxYear !== 2026) {
      blockers.push(`Persisted Form 4137 facts are unsupported for tax year ${input.taxYear}.`);
    }
    if (row.tax_year === undefined || row.tax_year === null) {
      blockers.push('A persisted Form 4137 record does not establish its tax year.');
    }
    const record = recordFromRow({
      phase: 2,
      sourceTable: 'tax_form_4137_recipient_facts',
      row,
      requestedProfileId: input.taxProfileId,
      year: row.tax_year === undefined || row.tax_year === null ? null : Number(row.tax_year),
      yearBasis: row.tax_year === undefined || row.tax_year === null ? 'unresolved' : 'source_row',
    });
    if (record) records.push(record);
    else blockers.push('A persisted Form 4137 recipient row has no stable record identifier.');
  }
  if (input.form4137Records.some((row) => !isRecord(row))) {
    blockers.push('A persisted Form 4137 recipient row is not a valid record object.');
  }
  coverage(2, 'tax_form_4137_recipient_facts', 'loaded', form4137Rows.length);

  const form8919Rows = input.form8919Records.filter(isRecord);
  const seenForm8919Recipients = new Set<string>();
  for (const row of form8919Rows) {
    addOwnerYearBlocker(blockers, 'tax_form_8919_recipient_facts', row, input.taxProfileId, input.taxYear);
    if (row.recipient !== 'primary' && row.recipient !== 'spouse') {
      blockers.push('A persisted Form 8919 record has an unsupported recipient.');
    } else if (seenForm8919Recipients.has(row.recipient)) {
      blockers.push(`Persisted Form 8919 facts contain duplicate ${row.recipient} recipient records.`);
    } else {
      seenForm8919Recipients.add(row.recipient);
    }
    if (row.tax_year === undefined || row.tax_year === null) {
      blockers.push('A persisted Form 8919 record does not establish its tax year.');
    }
    const record = recordFromRow({
      phase: 2,
      sourceTable: 'tax_form_8919_recipient_facts',
      row,
      requestedProfileId: input.taxProfileId,
      year: row.tax_year === undefined || row.tax_year === null ? null : Number(row.tax_year),
      yearBasis: row.tax_year === undefined || row.tax_year === null ? 'unresolved' : 'source_row',
    });
    if (record) records.push(record);
    else blockers.push('A persisted Form 8919 recipient row has no stable record identifier.');
  }
  if (input.form8919Records.some((row) => !isRecord(row))) {
    blockers.push('A persisted Form 8919 recipient row is not a valid record object.');
  }
  coverage(2, 'tax_form_8919_recipient_facts', 'loaded', form8919Rows.length);

  const schedule1AMagiRows = (input.schedule1AMagiFacts ?? []).filter(isRecord);
  if (input.taxYear === 2025 || input.taxYear === 2026) {
    const schedule1AMagiTable = input.taxYear === 2025
      ? 'tax_phase2_schedule1a_magi_facts'
      : 'tax_phase2_schedule1a_2026_magi_facts';
    if (schedule1AMagiRows.length > 1) {
      blockers.push('Persisted Schedule 1-A MAGI facts contain multiple return-level rows for one tax profile.');
    }
    for (const [index, row] of schedule1AMagiRows.entries()) {
      addOwnerYearBlocker(blockers, schedule1AMagiTable, row, input.taxProfileId, input.taxYear);
      if (row.tax_year === undefined || row.tax_year === null) {
        blockers.push('Persisted Schedule 1-A MAGI facts do not establish their tax year.');
      }
      const record = recordFromRow({
        phase: 2,
        sourceTable: schedule1AMagiTable,
        row: { ...row, id: row.id ?? `${input.taxProfileId}:schedule1a-magi:${index + 1}` },
        requestedProfileId: input.taxProfileId,
        year: row.tax_year === undefined || row.tax_year === null ? null : Number(row.tax_year),
        yearBasis: row.tax_year === undefined || row.tax_year === null ? 'unresolved' : 'source_row',
        recipient: 'return_level',
      });
      if (record) records.push(record);
      else blockers.push('Persisted Schedule 1-A MAGI facts have no stable source row identifier.');
    }
    if ((input.schedule1AMagiFacts ?? []).some((row) => !isRecord(row))) {
      blockers.push('A persisted Schedule 1-A MAGI row is not a valid record object.');
    }
    coverage(2, schedule1AMagiTable, 'loaded', schedule1AMagiRows.length);
  } else {
    if (schedule1AMagiRows.length > 0) {
      blockers.push(`The Schedule 1-A MAGI fact collection cannot be attached to tax year ${input.taxYear}.`);
    }
    coverage(2, 'tax_phase2_schedule1a_magi_facts', 'not_applicable', 0);
  }

  for (const table of PHASE3_REPORTED_STATEMENT_TABLES) {
    const label = PHASE3_REPORTED_STATEMENT_LABELS[table];
    const rawRows = input.phase3ReportedStatements?.[table];
    if (!rawRows) {
      coverage(3, table, 'unavailable', null);
      blockers.push(`Persisted ${label} source statements could not be loaded into the canonical return review.`);
      continue;
    }
    const rows = rawRows.filter(isRecord);
    coverage(3, table, 'loaded', rows.length);
    if (rawRows.length !== rows.length) {
      blockers.push(`${label} contains a row that is not a valid record object.`);
    }
    for (const row of rows) {
      addOwnerYearBlocker(blockers, table, row, input.taxProfileId, input.taxYear);
      const rawYear = row.tax_year;
      const rowYear = rawYear === null || rawYear === undefined ? null : Number(rawYear);
      if (rowYear === null || !Number.isSafeInteger(rowYear)) {
        blockers.push(`${label} source statement does not establish a valid tax year.`);
      }
      const reportedFacts = isRecord(row.reported_facts) ? row.reported_facts : null;
      const rawRecipient = row.recipient ?? reportedFacts?.recipient;
      const recipient = rawRecipient === 'primary' || rawRecipient === 'spouse'
        ? rawRecipient
        : rawRecipient === 'return_level' ? 'return_level' : 'unknown';
      if (recipient === 'unknown') {
        blockers.push(`${label} source statement does not establish a supported recipient.`);
      }
      const record = recordFromRow({
        phase: 3,
        sourceTable: table,
        row,
        requestedProfileId: input.taxProfileId,
        year: rowYear,
        yearBasis: rowYear === null || !Number.isSafeInteger(rowYear) ? 'unresolved' : 'source_row',
        recipient,
      });
      if (record) records.push(record);
      else blockers.push(`${label} source statement has no stable record identifier.`);
    }
  }

  const profilePhaseRows: ReadonlyArray<{
    phase: 3 | 4 | 5 | 6;
    sourceTable: string;
    idSuffix: string;
    fields: Readonly<Record<string, unknown>>;
  }> = [
    {
      phase: 3,
      sourceTable: 'profile_business_asset_investment_rental_facts',
      idSuffix: 'phase3-profile-facts',
      fields: {
        businesses: profileFactsObject.businesses ?? null,
        assets: profileFactsObject.assets ?? null,
        investments: profileFactsObject.investments ?? null,
        rentals: profileFactsObject.rentals ?? null,
      },
    },
    {
      phase: 4,
      sourceTable: 'profile_adjustment_preferences',
      idSuffix: 'phase4-profile-facts',
      fields: { deductions: profileFactsObject.deductions ?? null },
    },
    {
      phase: 5,
      sourceTable: 'profile_itemized_deduction_preferences',
      idSuffix: 'phase5-profile-facts',
      fields: { deductions: profileFactsObject.deductions ?? null },
    },
    {
      phase: 6,
      sourceTable: 'profile_special_situations',
      idSuffix: 'phase6-profile-facts',
      fields: { specialSituations: profileFactsObject.specialSituations ?? null },
    },
  ];
  for (const profileRow of profilePhaseRows) {
    const record = recordFromRow({
      phase: profileRow.phase,
      sourceTable: profileRow.sourceTable,
      row: {
        id: `${input.taxProfileId}:${profileRow.idSuffix}`,
        tax_profile_id: input.taxProfileId,
        tax_year: input.taxYear,
        ...profileRow.fields,
      },
      requestedProfileId: input.taxProfileId,
      year: input.taxYear,
      yearBasis: 'requested_profile',
    });
    if (record) records.push(record);
    coverage(profileRow.phase, profileRow.sourceTable, 'loaded', 1);
  }

  const phase3Businesses = (input.phase345.recordsByTable.tax_businesses ?? []).filter(isRecord);
  const businessesById = new Map(phase3Businesses
    .filter((row) => typeof row.id === 'string')
    .map((row) => [String(row.id), row]));
  for (const table of PHASE345_TABLES) {
    const phase = PHASE345_TABLE_PHASE[table];
    const rawRows = input.phase345.recordsByTable[table] ?? [];
    if (input.phase345.loadStatus === 'unavailable') {
      coverage(phase, table, 'unavailable', null);
      continue;
    }
    const rows = rawRows.filter(isRecord);
    coverage(phase, table, 'loaded', rows.length);
    if (rawRows.length !== rows.length) blockers.push(`${table} contains a row that is not a valid record object.`);
    for (const row of rows) {
      addOwnerYearBlocker(blockers, table, row, input.taxProfileId, input.taxYear);
      const businessId = typeof row.business_id === 'string' ? row.business_id : null;
      const parentBusiness = phase === 3 && table !== 'tax_businesses' && businessId
        ? businessesById.get(businessId)
        : undefined;
      let yearBasis: CanonicalFederalSourceRecord['taxYearBasis'] = 'source_row';
      let rowYear = row.tax_year === undefined || row.tax_year === null ? null : Number(row.tax_year);
      if (phase === 3 && table !== 'tax_businesses') {
        rowYear = parentBusiness && parentBusiness.tax_year !== undefined ? Number(parentBusiness.tax_year) : null;
        yearBasis = parentBusiness ? 'business_parent' : 'unresolved';
        if (!parentBusiness) blockers.push(`${table} is not linked to a business in the selected profile and tax year.`);
        if (rowYear !== input.taxYear) blockers.push(`${table} has no matching selected business for requested tax year ${input.taxYear}.`);
      }
      const record = recordFromRow({
        phase,
        sourceTable: table,
        row,
        requestedProfileId: input.taxProfileId,
        year: rowYear,
        yearBasis,
        recipient: phase === 3 && table !== 'tax_businesses' && table !== 'tax_1099_forms'
          && (parentBusiness?.recipient === 'primary' || parentBusiness?.recipient === 'spouse')
          ? parentBusiness.recipient
          : undefined,
      });
      if (record) records.push(record);
      else blockers.push(`${table} contains a row without a stable record identifier.`);
    }
  }
  if (input.phase345.loadStatus === 'unavailable') {
    blockers.push('Phase 3–5 persisted fact records could not be loaded for canonical year-scoped review.');
  }

  const phase6Rows = input.phase6Claims.filter(isRecord);
  for (const row of phase6Rows) {
    addOwnerYearBlocker(blockers, 'tax_federal_credit_claim_inventory', row, input.taxProfileId, input.taxYear);
    const form1095AReport = inspectPhase6Form1095AReport(row.reported_facts, Number(row.tax_year));
    if (form1095AReport.present && row.credit_family !== 'premium_tax_credit') {
      blockers.push('Structured Form 1095-A report data is attached to a non-PTC claim and cannot be used as a source-form record.');
    } else if (form1095AReport.present && !form1095AReport.valid) {
      blockers.push(form1095AReport.reason ?? 'A persisted Form 1095-A report does not match the supported source contract.');
    } else if (form1095AReport.present) {
      blockers.push('Structured Form 1095-A line reports remain taxpayer-reported and unreviewed; they are not Form 8962 calculation inputs.');
    }
    const record = recordFromRow({
      phase: 6,
      sourceTable: 'tax_federal_credit_claim_inventory',
      row,
      requestedProfileId: input.taxProfileId,
      year: row.tax_year === undefined ? null : Number(row.tax_year),
      yearBasis: row.tax_year === undefined ? 'unresolved' : 'source_row',
      recipient: 'return_level',
    });
    if (record) records.push(record);
    else blockers.push('A Phase 6 claim row has no stable record identifier.');
  }
  if (input.phase6Claims.some((row) => !isRecord(row))) blockers.push('A Phase 6 claim row is not a valid record object.');
  validatePhase6RevisionLinks(phase6Rows, blockers);
  coverage(6, 'tax_federal_credit_claim_inventory', 'loaded', phase6Rows.length);

  const recordsBySourceKey = new Map<string, CanonicalFederalSourceRecord[]>();
  for (const record of records) {
    const key = `${record.sourceTable}:${record.sourceRecordId}`;
    recordsBySourceKey.set(key, [...(recordsBySourceKey.get(key) ?? []), record]);
  }
  const sourceArtifacts = sourceArtifactCandidates.filter((artifact) => {
    const matches = recordsBySourceKey.get(`${artifact.sourceTable}:${artifact.sourceRecordId}`);
    if (!matches?.length) {
      blockers.push('A source-artifact link does not point to a fact row assembled for this return.');
      return false;
    }
    return true;
  });
  const artifactsBySourceKey = new Map<string, CanonicalReturnSourceArtifact[]>();
  for (const artifact of sourceArtifacts) {
    const key = `${artifact.sourceTable}:${artifact.sourceRecordId}`;
    artifactsBySourceKey.set(key, [...(artifactsBySourceKey.get(key) ?? []), artifact]);
  }
  const recordsWithArtifacts = records.map((record): CanonicalFederalSourceRecord => {
    const linkedDocuments = artifactsBySourceKey.get(`${record.sourceTable}:${record.sourceRecordId}`) ?? [];
    if (linkedDocuments.length === 0) return record;
    const first = linkedDocuments[0];
    return {
      ...record,
      sourceArtifact: {
        ...record.sourceArtifact,
        status: 'linked_needs_review',
        documentId: first.documentId,
        sha256: first.sha256,
        pageLocator: first.pageLocator,
        linkedDocuments,
      },
    };
  });

  const unknownFieldCount = recordsWithArtifacts.reduce((count, record) => count
    + Object.values(record.fields).filter((field) => field.state === 'unknown').length, 0);
  const unconfirmedZeroCount = recordsWithArtifacts.reduce((count, record) => count
    + Object.values(record.fields).filter((field) => field.state === 'zero_unconfirmed').length, 0);
  if (unconfirmedZeroCount > 0) {
    blockers.push(`${unconfirmedZeroCount} persisted zero value(s) cannot be distinguished from database defaults or explicitly confirmed taxpayer zeros.`);
  }
  if (unknownFieldCount > 0) {
    blockers.push(`${unknownFieldCount} persisted fact field(s) are missing, malformed, or outside the canonical value contract and require review.`);
  }
  for (const collection of collections) {
    if (collection.status === 'loaded' && collection.recordCount === 0) {
      emptyLoadedCollectionCount.set(
        collection.phase,
        (emptyLoadedCollectionCount.get(collection.phase) ?? 0) + 1,
      );
    }
  }
  for (const [phase, count] of emptyLoadedCollectionCount) {
    blockers.push(`Phase ${phase} has no rows in ${count} loaded source collection(s); absence does not establish zero activity or that a fact is not applicable.`);
  }

  return {
    contractVersion: CANONICAL_FEDERAL_RETURN_FACTS_VERSION,
    taxProfileId: input.taxProfileId,
    taxYear: input.taxYear,
    status: 'reported_needs_review',
    calculationPermitted: false,
    calculationInputValuesUsed: false,
    records: recordsWithArtifacts,
    collections,
    sourceArtifacts,
    diagnostics: {
      recordCount: records.length,
      unknownFieldCount,
      unconfirmedZeroCount,
      linkedSourceArtifactCount: input.sourceArtifacts?.loadStatus === 'loaded'
        ? sourceArtifacts.length
        : null,
      verifiedFactCount: 0,
    },
    blockers: [...new Set(blockers)],
  };
}
