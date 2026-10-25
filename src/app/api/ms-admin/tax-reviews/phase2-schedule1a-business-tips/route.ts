import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { resolve1099Forms } from '@/engines/tax/accuracy/1099-correction-integrity';
import {
  PHASE2_SCHEDULE1A_1099_COMMON_FIELDS,
  PHASE2_SCHEDULE1A_1099_GROSS_FIELDS,
  PHASE2_SCHEDULE1A_1099_2026_TIP_FIELDS,
  PHASE2_SCHEDULE1A_BUSINESS_DEDUCTION_FIELDS,
  PHASE2_SCHEDULE1A_BUSINESS_FIELDS,
  phase2Schedule1ABusinessTipValueDigest,
  type Phase2Schedule1ABusinessTipReviewOutcome,
  type Phase2Schedule1ABusinessTipSourceField,
  type Phase2Schedule1ABusinessTipSourceTable,
} from '@/engines/tax/accuracy/phase2-schedule1a-business-tip-review-contract';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import type { Database } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type Admin = SupabaseClient<Database>;
type Row = Record<string, unknown>;
type Year = 2024 | 2025 | 2026;
type SourceKind = Database['public']['Tables']['tax_return_source_artifacts']['Row']['source_kind'];
type SourceTable = Phase2Schedule1ABusinessTipSourceTable;
type SourceField = Phase2Schedule1ABusinessTipSourceField;

const yearSchema = z.coerce.number().int().refine((year) => year === 2024 || year === 2025 || year === 2026, {
  message: 'Schedule 1-A business-tip source review supports 2024–2026.',
});
const querySchema = z.object({ taxYear: yearSchema, afterId: z.uuid().optional() }).strict();
const sourceTableSchema = z.enum(['tax_businesses', 'tax_1099_forms']);
const sourceFieldSchema = z.enum([
  'business_name', 'recipient', 'phase2_schedule1a_schedule_c_line31_net_profit_cents',
  'phase2_schedule1a_deductible_self_employment_tax_cents',
  'phase2_schedule1a_self_employed_retirement_plan_deduction_cents',
  'phase2_schedule1a_se_health_insurance_deduction_cents',
  'phase2_schedule1a_other_allocable_excluding_named_cents',
  'payer_name', 'form_type', 'reporting_status',
  'nec_box1_nonemployee_compensation_cents', 'misc_box3_other_income_cents',
  'k_box1a_gross_amount_cents', 'phase2_schedule1a_qualified_tips_cents',
  'nec_box1b_qualified_tips_cents', 'misc_box13a_qualified_tips_cents', 'k_box1c_qualified_tips_cents',
]);
const postSchema = z.object({
  taxYear: z.number().int().refine((year) => year === 2025 || year === 2026),
  sourceRecordTable: sourceTableSchema,
  sourceRecordId: z.uuid(),
  sourceArtifactId: z.uuid(),
  recipient: z.enum(['primary', 'spouse']),
  sourceField: sourceFieldSchema,
  observedValue: z.string().trim().max(500).nullable(),
  unableToReconcile: z.boolean(),
  sourcePage: z.number().int().min(1).max(300),
}).strict().superRefine((payload, context) => {
  if (payload.unableToReconcile && payload.observedValue !== null) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'Clear the observed value when the source could not be reconciled.' });
  }
  if (!payload.unableToReconcile && payload.observedValue === null) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'Enter the value shown on the source. Enter 0.00 for a reviewed zero amount.' });
  }
});

interface OwnerRow extends Row {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}
interface SourceRow extends Row {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly document_id: string;
  readonly source_record_table: string;
  readonly source_record_id: string;
  readonly source_kind: SourceKind;
  readonly evidence_status: string;
  readonly created_by: string;
  readonly sha256_at_link: string;
  readonly page_locator: string | null;
}
interface DocumentRow extends Row {
  readonly id: string;
  readonly user_id: string;
  readonly file_name: string;
  readonly storage_path: string | null;
  readonly file_size: number;
  readonly checksum_sha256: string | null;
}

const businessOnlyFields = [
  'business_name',
  'phase2_schedule1a_schedule_c_line31_net_profit_cents',
  ...PHASE2_SCHEDULE1A_BUSINESS_DEDUCTION_FIELDS,
] as const;
const amountFields = new Set<string>([
  'phase2_schedule1a_schedule_c_line31_net_profit_cents',
  ...PHASE2_SCHEDULE1A_BUSINESS_DEDUCTION_FIELDS,
  'nec_box1_nonemployee_compensation_cents', 'misc_box3_other_income_cents', 'k_box1a_gross_amount_cents',
  'phase2_schedule1a_qualified_tips_cents', 'nec_box1b_qualified_tips_cents',
  'misc_box13a_qualified_tips_cents', 'k_box1c_qualified_tips_cents',
]);

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

async function authorizeReviewer(): Promise<{ readonly actorId: string; readonly role: 'tax-reviewer' } | NextResponse> {
  try {
    const { user, role } = await requireAdminRole(['tax-reviewer']);
    if (role !== 'tax-reviewer') return errorResponse('Your role is not authorized for independent tax review.', 403);
    return { actorId: user.id, role };
  } catch (error) {
    if (isAdminAuthorizationError(error)) return errorResponse(error.message, error.status);
    throw error;
  }
}

function isResponse(value: unknown): value is NextResponse {
  return value instanceof NextResponse;
}

function comparisonKey(table: SourceTable, recordId: string, field: SourceField): string {
  return `${table}:${recordId}:${field}`;
}

function hasServiceKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function sourceKindForField(year: Year, table: SourceTable, field: SourceField): SourceKind {
  if (table === 'tax_businesses') {
    return (PHASE2_SCHEDULE1A_BUSINESS_DEDUCTION_FIELDS as readonly string[]).includes(field)
      ? 'schedule1a_business_tips' : 'schedule_c';
  }
  if (field === 'phase2_schedule1a_qualified_tips_cents') return 'schedule1a_business_tips';
  if (year === 2026 && field === 'nec_box1b_qualified_tips_cents') return '1099';
  if (year === 2026 && field === 'misc_box13a_qualified_tips_cents') return '1099';
  if (year === 2026 && field === 'k_box1c_qualified_tips_cents') return '1099';
  return '1099';
}

function fieldsForSource(year: Year, table: SourceTable, row: Row, sourceKind: string): readonly SourceField[] {
  if (table === 'tax_businesses') {
    if (sourceKind === 'schedule_c') return PHASE2_SCHEDULE1A_BUSINESS_FIELDS.filter((field) =>
      !(PHASE2_SCHEDULE1A_BUSINESS_DEDUCTION_FIELDS as readonly string[]).includes(field));
    if (sourceKind === 'schedule1a_business_tips') return PHASE2_SCHEDULE1A_BUSINESS_DEDUCTION_FIELDS;
    return [];
  }
  if (table !== 'tax_1099_forms') return [];
  if (sourceKind === 'schedule1a_business_tips' && year === 2025) return ['phase2_schedule1a_qualified_tips_cents'];
  if (sourceKind !== '1099') return [];
  const formType = row.form_type as keyof typeof PHASE2_SCHEDULE1A_1099_GROSS_FIELDS;
  const grossField = PHASE2_SCHEDULE1A_1099_GROSS_FIELDS[formType];
  if (!grossField) return [];
  return [
    ...PHASE2_SCHEDULE1A_1099_COMMON_FIELDS,
    grossField,
    ...(year === 2026 ? [PHASE2_SCHEDULE1A_1099_2026_TIP_FIELDS[formType]] : []),
  ];
}

function reportedDigest(input: {
  readonly profileId: string;
  readonly year: Year;
  readonly table: SourceTable;
  readonly row: Row;
  readonly recipient: 'primary' | 'spouse';
  readonly field: SourceField;
}): string | null {
  if (input.row.id === null || input.row[input.field] === null || input.row[input.field] === undefined) return null;
  return phase2Schedule1ABusinessTipValueDigest({
    taxProfileId: input.profileId,
    taxYear: input.year,
    sourceRecordTable: input.table,
    sourceRecordId: String(input.row.id),
    recipient: input.recipient,
    sourceField: input.field,
    value: input.row[input.field],
  });
}

function digestObservedValue(year: Year, table: SourceTable, field: SourceField, value: string): unknown | null {
  if (!amountFields.has(field)) {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  const signed = field === 'phase2_schedule1a_schedule_c_line31_net_profit_cents';
  const expression = signed ? /^-?(0|[1-9]\d*)(?:\.(\d{1,2}))?$/ : /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/;
  const match = expression.exec(value.trim());
  if (!match) return null;
  const isNegative = signed && value.trim().startsWith('-');
  const wholeText = isNegative ? value.trim().slice(1).split('.')[0]! : match[1]!;
  const fractionText = (match[2] ?? '').padEnd(2, '0');
  const cents = BigInt(wholeText) * 100n + BigInt(fractionText || '0');
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return isNegative && cents !== 0n ? -Number(cents) : Number(cents);
}

function isFieldForYearAndTable(year: Year, table: SourceTable, field: SourceField, row: Row): boolean {
  if (table === 'tax_businesses') return (PHASE2_SCHEDULE1A_BUSINESS_FIELDS as readonly string[]).includes(field);
  if ((businessOnlyFields as readonly string[]).includes(field)) return false;
  if (field === 'phase2_schedule1a_qualified_tips_cents') return year === 2025;
  if (field === 'nec_box1b_qualified_tips_cents') return year === 2026 && row.form_type === '1099_nec';
  if (field === 'misc_box13a_qualified_tips_cents') return year === 2026 && row.form_type === '1099_misc';
  if (field === 'k_box1c_qualified_tips_cents') return year === 2026 && row.form_type === '1099_k';
  return row.form_type === '1099_nec'
    ? field === 'payer_name' || field === 'form_type' || field === 'recipient' || field === 'reporting_status' || field === 'nec_box1_nonemployee_compensation_cents'
    : row.form_type === '1099_misc'
      ? field === 'payer_name' || field === 'form_type' || field === 'recipient' || field === 'reporting_status' || field === 'misc_box3_other_income_cents'
      : row.form_type === '1099_k'
        ? field === 'payer_name' || field === 'form_type' || field === 'recipient' || field === 'reporting_status' || field === 'k_box1a_gross_amount_cents'
        : false;
}

function latestReviewKey(row: Row): string {
  return `${row.source_record_table}:${row.source_record_id}:${row.source_field}`;
}

function reviewStatus(row: Row | undefined, digest: string | null, source: SourceRow): string {
  if (!row) return 'not reviewed';
  if (row.source_artifact_id !== source.id || row.reported_value_sha256 !== digest
    || row.source_document_sha256 !== source.sha256_at_link) return 'stale';
  return String(row.review_outcome).replaceAll('_', ' ');
}

async function loadOwner(admin: Admin, profileId: string, year: Year): Promise<OwnerRow | null> {
  const { data, error } = await admin.from('tax_profiles').select('id,user_id,tax_year')
    .eq('id', profileId).eq('tax_year', year).maybeSingle();
  if (error) throw error;
  return data as OwnerRow | null;
}

async function loadFact(admin: Admin, table: SourceTable, recordId: string, profileId: string, year: Year): Promise<Row | null> {
  if (table === 'tax_businesses') {
    const { data, error } = await admin.from('tax_businesses').select('*')
      .eq('id', recordId).eq('tax_profile_id', profileId).eq('tax_year', year).maybeSingle();
    if (error) throw error;
    return data as Row | null;
  }
  const { data, error } = await admin.from('tax_1099_forms').select('*')
    .eq('id', recordId).eq('tax_profile_id', profileId).maybeSingle();
  if (error) throw error;
  const form = data as Row | null;
  if (!form || typeof form.business_id !== 'string') return null;
  const { data: business, error: businessError } = await admin.from('tax_businesses').select('id,tax_year,recipient')
    .eq('id', form.business_id).eq('tax_profile_id', profileId).eq('tax_year', year).maybeSingle();
  if (businessError) throw businessError;
  if (!business || business.recipient !== form.recipient) return null;
  return { ...form, tax_year: year };
}

async function isCurrentReviewFact(admin: Admin, input: {
  readonly owner: OwnerRow;
  readonly table: SourceTable;
  readonly fact: Row;
}): Promise<boolean> {
  const { data: events, error: eventError } = await admin.from('tax_phase3_fact_intake_events')
    .select('supersedes_source_record_table,supersedes_source_record_id')
    .eq('tax_profile_id', input.owner.id).eq('tax_year', input.owner.tax_year);
  if (eventError) throw eventError;
  const superseded = new Set((events ?? []).flatMap((event) =>
    typeof event.supersedes_source_record_table === 'string' && typeof event.supersedes_source_record_id === 'string'
      ? [`${event.supersedes_source_record_table}:${event.supersedes_source_record_id}`]
      : [],
  ));
  const recordId = typeof input.fact.id === 'string' ? input.fact.id : '';
  if (!recordId || superseded.has(`${input.table}:${recordId}`)) return false;
  if (input.table === 'tax_businesses') return true;
  if (typeof input.fact.business_id !== 'string' || typeof input.fact.form_type !== 'string') return false;

  const { data: forms, error: formsError } = await admin.from('tax_1099_forms').select('*')
    .eq('business_id', input.fact.business_id);
  if (formsError) throw formsError;
  const formType = input.fact.form_type;
  const label = formType === '1099_nec' ? 'Form 1099-NEC'
    : formType === '1099_misc' ? 'Form 1099-MISC'
      : formType === '1099_k' ? 'Form 1099-K' : null;
  if (!label) return false;
  const currentForms = (forms ?? []).filter((form) =>
    form.tax_profile_id === input.owner.id
      && !superseded.has(`tax_1099_forms:${form.id}`)
      && form.form_type === formType,
  );
  const correctionBlockers: string[] = [];
  const correctionWarnings: string[] = [];
  const active = resolve1099Forms(currentForms.map((form) => ({
    ...form,
    id: String(form.id),
    recipient: form.recipient as 'primary' | 'spouse',
    reportingStatus: form.reporting_status as 'original' | 'corrected_replacement' | 'duplicate_disputed',
    correctsFormId: typeof form.corrects_form_id === 'string' ? form.corrects_form_id : undefined,
  })), label, correctionBlockers, correctionWarnings);
  return correctionBlockers.length === 0 && active.some((form) => form.id === recordId);
}

async function loadSource(admin: Admin, input: {
  readonly owner: OwnerRow;
  readonly table: SourceTable;
  readonly recordId: string;
  readonly sourceArtifactId: string;
  readonly sourceKind: SourceKind;
}) {
  const query = admin.from('tax_return_source_artifacts').select('*')
    .eq('tax_profile_id', input.owner.id).eq('tax_year', input.owner.tax_year)
    .eq('source_record_table', input.table).eq('source_record_id', input.recordId)
    .eq('source_kind', input.sourceKind).eq('evidence_status', 'uploaded_needs_review');
  const { data, error } = await query;
  if (error) throw error;
  const sources = (data ?? []) as SourceRow[];
  if (sources.length !== 1 || sources[0]?.id !== input.sourceArtifactId) return null;
  const source = sources[0]!;
  if (source.created_by !== input.owner.user_id || !/^[0-9a-f]{64}$/.test(source.sha256_at_link)) return null;
  const { data: document, error: documentError } = await admin.from('documents').select('*')
    .eq('id', source.document_id).eq('user_id', input.owner.user_id).maybeSingle();
  if (documentError) throw documentError;
  const typedDocument = document as DocumentRow | null;
  if (!typedDocument || typedDocument.user_id !== input.owner.user_id
    || typedDocument.checksum_sha256 !== source.sha256_at_link
    || !typedDocument.storage_path || typedDocument.file_size > 50 * 1024 * 1024) return null;
  return { source, document: typedDocument };
}

async function verifyBytes(admin: Admin, document: DocumentRow, expected: string): Promise<boolean> {
  const { data, error } = await admin.storage.from('documents').download(document.storage_path!);
  if (error || !data || data.size > 50 * 1024 * 1024) return false;
  return createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex') === expected;
}

export const GET = withApiSecurity(
  { requireAuth: true, schema: querySchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    if (!hasServiceKey()) return errorResponse('Server-side Schedule 1-A business-tip review is unavailable.', 503);
    const admin = createAdminClient();
    const year = payload.taxYear as Year;
    if (year === 2024) {
      return NextResponse.json({
        records: [],
        nextCursor: null,
        status: 'not_applicable',
        calculationPermitted: false,
        verifiedFactCount: 0,
        message: 'Schedule 1-A and the section 224 qualified-tip deduction do not apply to tax year 2024.',
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const pageSize = 20;
    let artifactQuery = admin.from('tax_return_source_artifacts').select('*')
      .eq('tax_year', year)
      .in('source_record_table', ['tax_businesses', 'tax_1099_forms'])
      .in('source_kind', ['schedule_c', '1099', 'schedule1a_business_tips'])
      .eq('evidence_status', 'uploaded_needs_review')
      .order('id', { ascending: true }).limit(pageSize + 1);
    if (payload.afterId) artifactQuery = artifactQuery.gt('id', payload.afterId);
    const { data: artifactPage, error: artifactError } = await artifactQuery;
    if (artifactError) throw artifactError;
    const sources = (artifactPage ?? []).slice(0, pageSize) as SourceRow[];
    if (sources.length === 0) {
      return NextResponse.json({ records: [], nextCursor: null, calculationPermitted: false, verifiedFactCount: 0 }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const profileIds = [...new Set(sources.map((source) => source.tax_profile_id))];
    const businessSourceIds = [...new Set(sources.filter((source) => source.source_record_table === 'tax_businesses').map((source) => source.source_record_id))];
    const formSourceIds = [...new Set(sources.filter((source) => source.source_record_table === 'tax_1099_forms').map((source) => source.source_record_id))];
    const ownerIds = [...new Set(sources.map((source) => source.created_by))];
    const allRecordIds = [...new Set([...businessSourceIds, ...formSourceIds])];
    const [profilesResult, businessesResult, formsResult, documentsResult, reviewsResult] = await Promise.all([
      admin.from('tax_profiles').select('id,user_id,tax_year').in('id', profileIds),
      businessSourceIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : admin.from('tax_businesses').select('*').in('id', businessSourceIds),
      formSourceIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : admin.from('tax_1099_forms').select('*').in('id', formSourceIds),
      admin.from('documents').select('*')
        .in('id', [...new Set(sources.map((source) => source.document_id))]).in('user_id', ownerIds),
      allRecordIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : admin.from('tax_phase2_schedule1a_business_tip_independent_reviews').select('*')
          .eq('tax_year', year).in('source_record_id', allRecordIds).order('review_sequence', { ascending: false }),
    ]);
    if (profilesResult.error) throw profilesResult.error;
    if (businessesResult.error) throw businessesResult.error;
    if (formsResult.error) throw formsResult.error;
    if (documentsResult.error) throw documentsResult.error;
    if (reviewsResult.error) throw reviewsResult.error;
    const linkedBusinessIds = [...new Set((formsResult.data ?? [])
      .map((row) => row.business_id)
      .filter((id): id is string => typeof id === 'string'))];
    const [linkedBusinessesResult, allFormsResult, intakeEventsResult] = await Promise.all([
      linkedBusinessIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : admin.from('tax_businesses').select('id,tax_profile_id,tax_year,recipient').in('id', linkedBusinessIds),
      linkedBusinessIds.length === 0
        ? Promise.resolve({ data: [], error: null })
        : admin.from('tax_1099_forms').select('*').in('business_id', linkedBusinessIds),
      admin.from('tax_phase3_fact_intake_events')
        .select('source_record_table,supersedes_source_record_table,supersedes_source_record_id')
        .in('tax_profile_id', profileIds).eq('tax_year', year),
    ]);
    if (linkedBusinessesResult.error) throw linkedBusinessesResult.error;
    if (allFormsResult.error) throw allFormsResult.error;
    if (intakeEventsResult.error) throw intakeEventsResult.error;
    const profiles = new Map((profilesResult.data ?? []).map((row) => [row.id, row as OwnerRow]));
    const businesses = new Map((businessesResult.data ?? []).map((row) => [row.id, row as Row]));
    for (const row of linkedBusinessesResult.data ?? []) businesses.set(row.id, row as Row);
    const forms = new Map((formsResult.data ?? []).map((row) => [row.id, row as Row]));
    const documents = new Map((documentsResult.data ?? []).map((row) => [row.id, row as DocumentRow]));
    const supersededRecords = new Set((intakeEventsResult.data ?? []).flatMap((event) =>
      typeof event.supersedes_source_record_table === 'string' && typeof event.supersedes_source_record_id === 'string'
        ? [`${event.supersedes_source_record_table}:${event.supersedes_source_record_id}`]
        : [],
    ));
    const allBusinessForms = (allFormsResult.data ?? []) as Row[];
    const formGroups = new Map<string, Row[]>();
    for (const form of allBusinessForms) {
      const businessId = typeof form.business_id === 'string' ? form.business_id : '';
      const business = businesses.get(businessId);
      const formType = typeof form.form_type === 'string' ? form.form_type : '';
      const formId = typeof form.id === 'string' ? form.id : '';
      if (!businessId || !formId || !business || Number(business.tax_year) !== year
        || !profileIds.includes(String(business.tax_profile_id))
        || supersededRecords.has(`tax_1099_forms:${formId}`)
        || !['1099_nec', '1099_misc', '1099_k'].includes(formType)) continue;
      const key = `${businessId}:${formType}`;
      const grouped = formGroups.get(key) ?? [];
      grouped.push(form);
      formGroups.set(key, grouped);
    }
    const activeFormIds = new Set<string>();
    for (const [key, group] of formGroups) {
      const formType = key.slice(key.lastIndexOf(':') + 1);
      const label = formType === '1099_nec' ? 'Form 1099-NEC'
        : formType === '1099_misc' ? 'Form 1099-MISC' : 'Form 1099-K';
      const correctionBlockers: string[] = [];
      const correctionWarnings: string[] = [];
      const resolved = resolve1099Forms(group.map((form) => ({
        ...form,
        id: String(form.id ?? ''),
        recipient: form.recipient as 'primary' | 'spouse',
        reportingStatus: form.reporting_status as 'original' | 'corrected_replacement' | 'duplicate_disputed',
        correctsFormId: typeof form.corrects_form_id === 'string' ? form.corrects_form_id : undefined,
      })), label, correctionBlockers, correctionWarnings);
      if (correctionBlockers.length === 0) {
        for (const form of resolved) activeFormIds.add(form.id);
      }
    }
    const latest = new Map<string, Row>();
    for (const review of reviewsResult.data ?? []) {
      const key = latestReviewKey(review as unknown as Row);
      if (!latest.has(key)) latest.set(key, review as unknown as Row);
    }
    const sourceCounts = new Map<string, number>();
    for (const source of sources) {
      const key = `${source.source_record_table}:${source.source_record_id}:${source.source_kind}`;
      sourceCounts.set(key, (sourceCounts.get(key) ?? 0) + 1);
    }

    const records: Row[] = [];
    for (const source of sources) {
      if (supersededRecords.has(`${source.source_record_table}:${source.source_record_id}`)) continue;
      const owner = profiles.get(source.tax_profile_id);
      const document = documents.get(source.document_id);
      const table = source.source_record_table as SourceTable;
      const fact = table === 'tax_businesses' ? businesses.get(source.source_record_id) : forms.get(source.source_record_id);
      if (!owner || !fact || owner.user_id === actor.actorId || owner.tax_year !== year
        || source.created_by !== owner.user_id || !document || document.user_id !== owner.user_id
        || document.checksum_sha256 !== source.sha256_at_link || !document.storage_path
        || document.file_size > 50 * 1024 * 1024) continue;
      const recipient = fact.recipient === 'primary' || fact.recipient === 'spouse' ? fact.recipient : null;
      if (!recipient) continue;
      const sourceKind = source.source_kind;
      const fields = fieldsForSource(year, table, fact, sourceKind);
      if (fields.length === 0) continue;
      if (table === 'tax_1099_forms') {
        if (!activeFormIds.has(source.source_record_id)) continue;
        const business = typeof fact.business_id === 'string' ? businesses.get(fact.business_id) : null;
        // The exact business may not be in this artifact page. Confirm it from the database before exposing a row.
        if (!business) {
          const { data: linkedBusiness, error: linkedBusinessError } = await admin.from('tax_businesses').select('id,tax_profile_id,tax_year,recipient')
            .eq('id', String(fact.business_id ?? '')).eq('tax_profile_id', owner.id).eq('tax_year', year).maybeSingle();
          if (linkedBusinessError) throw linkedBusinessError;
          if (!linkedBusiness || linkedBusiness.recipient !== recipient) continue;
        } else if (business.tax_profile_id !== owner.id || Number(business.tax_year) !== year || business.recipient !== recipient) continue;
      }
      const sourceCountKey = `${table}:${source.source_record_id}:${sourceKind}`;
      if (!await verifyBytes(admin, document, source.sha256_at_link)) continue;
      const signed = await admin.storage.from('documents').createSignedUrl(document.storage_path, 300);
      if (signed.error || !signed.data?.signedUrl) continue;
      for (const field of fields) {
        const digest = reportedDigest({ profileId: owner.id, year, table, row: fact, recipient, field });
        const prior = latest.get(comparisonKey(table, source.source_record_id, field));
        const canReview = digest !== null && (sourceCounts.get(sourceCountKey) ?? 0) === 1;
        records.push({
          taxYear: year,
          sourceRecordTable: table,
          sourceRecordId: source.source_record_id,
          sourceArtifactId: source.id,
          recipient,
          sourceField: field,
          valueKind: amountFields.has(field) ? 'amount' : 'text',
          sourceName: document.file_name,
          sourcePageLocator: source.page_locator,
          signedSourceUrl: signed.data.signedUrl,
          reviewStatus: reviewStatus(prior, digest, source),
          canReview,
        });
      }
    }

    return NextResponse.json({
      records,
      nextCursor: artifactPage && artifactPage.length > pageSize ? sources.at(-1)?.id ?? null : null,
      expiresInSeconds: 300,
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  { requireAuth: true, schema: postSchema, rateLimit: { max: 30, windowMs: 60_000 } },
  async (_req, { payload }) => {
    const actor = await authorizeReviewer();
    if (isResponse(actor)) return actor;
    if (!hasServiceKey()) return errorResponse('Server-side Schedule 1-A business-tip review is unavailable.', 503);
    const admin = createAdminClient();
    const year = payload.taxYear as Year;
    const identityResult = payload.sourceRecordTable === 'tax_businesses'
      ? await admin.from('tax_businesses').select('id,tax_profile_id,tax_year').eq('id', payload.sourceRecordId).maybeSingle()
      : await admin.from('tax_1099_forms').select('id,tax_profile_id').eq('id', payload.sourceRecordId).maybeSingle();
    if (identityResult.error) throw identityResult.error;
    if (!identityResult.data) return errorResponse('The selected Schedule 1-A business-tip fact is unavailable.', 404);
    const owner = await loadOwner(admin, identityResult.data.tax_profile_id, year);
    if (!owner || owner.user_id === actor.actorId) return errorResponse('A reviewer cannot review their own taxpayer source.', 403);
    const table = payload.sourceRecordTable as SourceTable;
    const fact = await loadFact(admin, table, payload.sourceRecordId, owner.id, year);
    if (!fact) return errorResponse('The selected Schedule 1-A business-tip fact is unavailable for this owner and year.', 404);
    if (!await isCurrentReviewFact(admin, { owner, table, fact })) {
      return errorResponse('The selected business or Form 1099 fact is superseded, disputed, or outside the active correction set.', 409);
    }
    const recipient = fact.recipient === 'primary' || fact.recipient === 'spouse' ? fact.recipient : null;
    const field = payload.sourceField as SourceField;
    if (!recipient || payload.recipient !== recipient || !isFieldForYearAndTable(year, table, field, fact)) {
      return errorResponse('The selected source field does not match the current owner, year, recipient, or fact type.', 409);
    }
    const sourceKind = sourceKindForField(year, table, field);
    const source = await loadSource(admin, { owner, table, recordId: payload.sourceRecordId, sourceArtifactId: payload.sourceArtifactId, sourceKind });
    if (!source) return errorResponse('The linked source is missing, ambiguous, or stale for this exact business-tip fact.', 409);
    if (!await verifyBytes(admin, source.document, source.source.sha256_at_link)) {
      return errorResponse('The linked source bytes do not match the immutable checksum.', 409);
    }
    const reported = reportedDigest({ profileId: owner.id, year, table, row: fact, recipient, field });
    if (!reported) return errorResponse('The current reported value is missing or could not be safely fingerprinted; enter an explicit zero when applicable.', 409);

    let observedDigest: string | null = null;
    let outcome: Phase2Schedule1ABusinessTipReviewOutcome;
    if (payload.unableToReconcile) {
      outcome = 'reviewer_unable_to_reconcile';
    } else {
      const observedValue = digestObservedValue(year, table, field, payload.observedValue!);
      if (observedValue === null) return errorResponse('Enter a valid source value; amounts may have at most two decimal places, and Schedule C line 31 may be negative.', 400);
      observedDigest = phase2Schedule1ABusinessTipValueDigest({
        taxProfileId: owner.id,
        taxYear: year,
        sourceRecordTable: table,
        sourceRecordId: payload.sourceRecordId,
        recipient,
        sourceField: field,
        value: observedValue,
      });
      if (!observedDigest) return errorResponse('The observed source value could not be safely fingerprinted.', 400);
      outcome = observedDigest === reported ? 'reviewer_matches_source' : 'reviewer_conflicts_with_source';
    }

    const { data: review, error } = await admin.from('tax_phase2_schedule1a_business_tip_independent_reviews').insert({
      tax_profile_id: owner.id,
      tax_year: year,
      source_record_table: table,
      source_record_id: payload.sourceRecordId,
      source_artifact_id: source.source.id,
      recipient,
      source_field: field,
      reported_value_sha256: reported,
      observed_value_sha256: observedDigest,
      source_document_sha256: source.source.sha256_at_link,
      source_page: payload.sourcePage,
      review_outcome: outcome,
      reviewer_role: actor.role,
      reviewed_by: actor.actorId,
    }).select('id,review_sequence,review_outcome,created_at').single();
    if (error) throw error;
    return NextResponse.json({
      review: { id: review.id, sequence: review.review_sequence, outcome: review.review_outcome, createdAt: review.created_at },
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
