import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { withApiSecurity } from '@/lib/api-security';
import { isAdminAuthorizationError, requireAdminRole } from '@/lib/auth/require-admin';
import { createAdminClient } from '@/services/supabase/admin';
import {
  phase6Form1095AReportedFactsSchema,
  type Phase6CoveredPersonReference,
} from '@/engines/tax/accuracy/phase6-form-1095a-reported-facts';
import {
  isPhase6IndependentReviewSourceField,
  phase6PartIIReviewFieldParts,
  phase6ReportSourceFieldValue,
  phase6ReportedValueDigest,
  phase6ReportedValuesEqual,
  type Phase6IndependentReviewSourceField,
  type Phase6ReportedReviewValue,
} from '@/engines/tax/accuracy/phase6-independent-review-contract';
import type { Database, Json } from '@/types/database';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const sourceFieldSchema = z.string().refine(isPhase6IndependentReviewSourceField).transform((field) => field as Phase6IndependentReviewSourceField);
const wholeDollarSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const observedTextSchema = z.string().min(1).max(160);
const observedPersonReferenceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('taxpayer') }).strict(),
  z.object({ kind: z.literal('household_member'), householdMemberId: z.uuid() }).strict(),
  z.object({ kind: z.literal('unmapped') }).strict(),
]).nullable();
const observedValueSchema = z.union([
  observedTextSchema,
  wholeDollarSchema,
  z.iso.date(),
  observedPersonReferenceSchema,
]).nullable();

function isExactCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const getSchema = z.object({
  taxYear: z.coerce.number().int().refine((year) => year === 2025),
  afterId: z.uuid().optional(),
  claimId: z.uuid().optional(),
  sourceArtifactId: z.uuid().optional(),
}).strict().superRefine((query, context) => {
  const selectingDocument = query.claimId !== undefined || query.sourceArtifactId !== undefined;
  if (selectingDocument && (!query.claimId || !query.sourceArtifactId || query.afterId)) {
    context.addIssue({ code: 'custom', message: 'Select both a claim and its source artifact, or request the review queue.' });
  }
});

const postSchema = z.object({
  taxYear: z.literal(2025),
  claimId: z.uuid(),
  sourceArtifactId: z.uuid(),
  statementRecordKey: z.uuid(),
  sourceField: sourceFieldSchema,
  month: z.number().int().min(1).max(12).nullable(),
  observedValue: observedValueSchema,
  unableToReconcile: z.boolean(),
  sourcePage: z.number().int().min(1).max(300).nullable(),
}).strict().superRefine((payload, context) => {
  const monthly = payload.sourceField.startsWith('monthly_');
  const partIIField = phase6PartIIReviewFieldParts(payload.sourceField);
  const isPartIPersonReference = payload.sourceField === 'part_i_recipient_person_reference'
    || payload.sourceField === 'part_i_spouse_person_reference';
  const isIdentityColumn = payload.sourceField === 'part_i_recipient_identity_column'
    || payload.sourceField === 'part_i_spouse_identity_column';
  const isPartIStatus = payload.sourceField.endsWith('_status')
    || payload.sourceField === 'part_ii_continuation_status';
  const isPartISpouseStatus = payload.sourceField === 'part_i_spouse_name_status'
    || payload.sourceField === 'part_i_spouse_ssn_status'
    || payload.sourceField === 'part_i_spouse_date_of_birth_status';
  const isPartIIIdentityStatus = partIIField?.field === 'ssn_status'
    || partIIField?.field === 'date_of_birth_status';
  const isTextValue = payload.sourceField === 'part_i_marketplace_identifier_value'
    || payload.sourceField === 'part_i_issuer_name_value'
    || payload.sourceField === 'part_i_policy_start_date_value'
    || payload.sourceField === 'part_i_policy_termination_date_value'
    || payload.sourceField === 'part_i_policy_number_sha256';
  if (monthly !== (payload.month !== null)) {
    context.addIssue({
      code: 'custom',
      path: ['month'],
      message: monthly ? 'Choose a month for a monthly Form 1095-A value.' : 'A month is not used for this field.',
    });
  }
  if (payload.unableToReconcile && payload.observedValue !== null) {
    context.addIssue({
      code: 'custom',
      path: ['observedValue'],
      message: 'A value must not be submitted when the field could not be reconciled.',
    });
  }
  const validObservedType = payload.unableToReconcile || payload.observedValue === null
    ? true
    : payload.sourceField === 'form_status'
      ? ['original', 'corrected', 'void'].includes(payload.observedValue as string)
      : partIIField?.field === 'line_status'
        ? ['blank', 'person_reported'].includes(payload.observedValue as string)
        : isPartIIIdentityStatus
          ? ['blank', 'reported'].includes(payload.observedValue as string)
        : partIIField?.field === 'person_reference'
          ? typeof payload.observedValue === 'object'
          : partIIField?.field === 'coverage_start_date' || partIIField?.field === 'coverage_termination_date'
            ? typeof payload.observedValue === 'string'
            : isPartIPersonReference
              ? typeof payload.observedValue === 'object'
              : isIdentityColumn
                ? ['not_reviewed', 'ssn', 'date_of_birth', 'blank'].includes(payload.observedValue as string)
                : isPartIStatus
                  ? isPartISpouseStatus
                    ? ['blank', 'reported'].includes(payload.observedValue as string)
                    : payload.sourceField === 'part_ii_continuation_status'
                      ? ['none', 'present'].includes(payload.observedValue as string)
                      : ['blank', 'reported'].includes(payload.observedValue as string)
                  : isTextValue
                    ? typeof payload.observedValue === 'string'
                    : typeof payload.observedValue === 'number';
  if (!validObservedType) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'The observed value type does not match the selected source field.' });
  }
  if (!payload.unableToReconcile && payload.observedValue !== null
    && payload.sourceField === 'part_i_policy_number_sha256'
    && (typeof payload.observedValue !== 'string' || payload.observedValue.trim().length < 1 || payload.observedValue.trim().length > 15)) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'Enter the policy number exactly as shown, up to 15 characters; only its SHA-256 fingerprint is recorded.' });
  }
  if (!payload.unableToReconcile && payload.observedValue !== null
    && (payload.sourceField === 'part_i_policy_start_date_value' || payload.sourceField === 'part_i_policy_termination_date_value')
    && (typeof payload.observedValue !== 'string' || !isExactCalendarDate(payload.observedValue))) {
    context.addIssue({ code: 'custom', path: ['observedValue'], message: 'Enter the exact valid date shown on the source.' });
  }
});

type SourceField = z.infer<typeof sourceFieldSchema>;
type Report = z.infer<typeof phase6Form1095AReportedFactsSchema>;
type AdminRole = 'tax-reviewer';
type ReadClient = SupabaseClient<Database>;

interface IndependentIdentityOption {
  readonly personReference: Phase6CoveredPersonReference;
  readonly label: string;
}

interface OwnerProfile {
  readonly id: string;
  readonly user_id: string;
  readonly tax_year: number;
}

interface SourceArtifact {
  readonly id: string;
  readonly tax_profile_id: string;
  readonly tax_year: number;
  readonly document_id: string;
  readonly source_record_table: string;
  readonly source_record_id: string;
  readonly source_kind: string;
  readonly sha256_at_link: string;
  readonly evidence_status: string;
  readonly created_by: string;
}

interface PrivateDocument {
  readonly id: string;
  readonly user_id: string;
  readonly storage_path: string;
  readonly checksum_sha256: string | null;
  readonly file_size: number;
}

interface IndependentReviewRow {
  readonly id: string;
  readonly claim_id: string;
  readonly source_artifact_id: string;
  readonly statement_record_key: string;
  readonly source_field: SourceField;
  readonly month: number | null;
  readonly review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
  readonly source_page: number | null;
  readonly created_at: string;
}

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

async function authorizeTaxReviewer(): Promise<{ readonly actorId: string; readonly role: AdminRole } | NextResponse> {
  try {
    const { user, role } = await requireAdminRole(['tax-reviewer']);
    if (role !== 'tax-reviewer') {
      return jsonError('Your role is not authorized for independent tax review.', 403);
    }
    return { actorId: user.id, role };
  } catch (error) {
    if (isAdminAuthorizationError(error)) return jsonError(error.message, error.status);
    throw error;
  }
}

function requireServiceKey() {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function parsedReport(value: unknown): Report | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const parsed = phase6Form1095AReportedFactsSchema.safeParse((value as Record<string, unknown>).form1095AReportedFacts);
  return parsed.success ? parsed.data : null;
}

function isCurrentClaimQuery(admin: ReadClient, claimId: string, ownerProfileId: string) {
  return admin
    .from('tax_federal_credit_claim_inventory')
    .select('id')
    .eq('tax_profile_id', ownerProfileId)
    .eq('tax_year', 2025)
    .eq('supersedes_id', claimId)
    .maybeSingle();
}

async function resolveLinkedDocument(
  admin: ReadClient,
  input: { readonly claimId: string; readonly sourceArtifactId: string; readonly ownerProfile: OwnerProfile },
): Promise<{ readonly artifact: SourceArtifact; readonly document: PrivateDocument } | null> {
  const { data: artifact, error: artifactError } = await admin
    .from('tax_return_source_artifacts')
    .select('id,tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,evidence_status,created_by')
    .eq('id', input.sourceArtifactId)
    .eq('tax_profile_id', input.ownerProfile.id)
    .eq('tax_year', 2025)
    .maybeSingle();
  if (artifactError) throw artifactError;
  if (!artifact
    || artifact.source_record_table !== 'tax_federal_credit_claim_inventory'
    || artifact.source_record_id !== input.claimId
    || artifact.source_kind !== 'federal_credit'
    || artifact.evidence_status !== 'uploaded_needs_review'
    || artifact.created_by !== input.ownerProfile.user_id) return null;

  const { data: document, error: documentError } = await admin
    .from('documents')
    .select('id,user_id,storage_path,checksum_sha256,file_size')
    .eq('id', artifact.document_id)
    .eq('user_id', input.ownerProfile.user_id)
    .maybeSingle();
  if (documentError) throw documentError;
  if (!document
    || document.user_id !== input.ownerProfile.user_id
    || document.checksum_sha256 !== artifact.sha256_at_link
    || !document.storage_path
    || document.file_size > 50 * 1024 * 1024) return null;

  return { artifact, document };
}

async function verifyLinkedBytes(admin: ReadClient, path: string, expectedDigest: string): Promise<boolean> {
  const { data, error } = await admin.storage.from('documents').download(path);
  if (error || !data) return false;
  return createHash('sha256').update(Buffer.from(await data.arrayBuffer())).digest('hex') === expectedDigest;
}

async function loadProfile(admin: ReadClient, profileId: string): Promise<OwnerProfile | null> {
  const { data, error } = await admin
    .from('tax_profiles')
    .select('id,user_id,tax_year')
    .eq('id', profileId)
    .eq('tax_year', 2025)
    .maybeSingle();
  if (error) throw error;
  return data;
}

function isNextResponse(value: unknown): value is NextResponse {
  return value instanceof NextResponse;
}

export const GET = withApiSecurity(
  {
    requireAuth: true,
    schema: getSchema,
    rateLimit: { max: 30, windowMs: 60_000 },
  },
  async (_req, { payload }) => {
    const actor = await authorizeTaxReviewer();
    if (isNextResponse(actor)) return actor;
    if (!requireServiceKey()) return jsonError('Server-side tax review is unavailable.', 503);

    const admin = createAdminClient();
    if (payload.claimId && payload.sourceArtifactId) {
      const { data: claim, error: claimError } = await admin
        .from('tax_federal_credit_claim_inventory')
        .select('id,tax_profile_id,tax_year,credit_family,reported_facts')
        .eq('id', payload.claimId)
        .eq('tax_year', 2025)
        .eq('credit_family', 'premium_tax_credit')
        .maybeSingle();
      if (claimError) throw claimError;
      if (!claim) return jsonError('The selected review claim is unavailable.', 404);

      const ownerProfile = await loadProfile(admin, claim.tax_profile_id);
      if (!ownerProfile) return jsonError('The selected review profile is unavailable.', 404);
      if (ownerProfile.user_id === actor.actorId) {
        return jsonError('An independent reviewer cannot access their own taxpayer source for review.', 403);
      }
      const report = parsedReport(claim.reported_facts as Json);
      if (!report) return jsonError('The selected claim has no valid structured 2025 Form 1095-A report.', 409);
      const { data: successors, error: successorError } = await isCurrentClaimQuery(admin, claim.id, ownerProfile.id);
      if (successorError) throw successorError;
      if (successors) return jsonError('Only the current claim revision can be reviewed.', 409);

      const linked = await resolveLinkedDocument(admin, {
        claimId: claim.id,
        sourceArtifactId: payload.sourceArtifactId,
        ownerProfile,
      });
      if (!linked) return jsonError('The selected private document is not valid for this claim and owner.', 404);
      if (!await verifyLinkedBytes(admin, linked.document.storage_path, linked.artifact.sha256_at_link)) {
        return jsonError('The linked document bytes no longer match the immutable source digest.', 409);
      }

      const { data: signed, error: signingError } = await admin.storage
        .from('documents')
        .createSignedUrl(linked.document.storage_path, 300);
      if (signingError || !signed?.signedUrl) return jsonError('The private source document could not be opened.', 502);

      return NextResponse.json({
        claimId: claim.id,
        sourceArtifactId: linked.artifact.id,
        signedUrl: signed.signedUrl,
        expiresInSeconds: 300,
        calculationPermitted: false,
        verifiedFactCount: 0,
      }, { headers: { 'Cache-Control': 'private, no-store' } });
    }

    const pageSize = 50;
    let claimsQuery = admin
      .from('tax_federal_credit_claim_inventory')
      .select('id,tax_profile_id,tax_year,credit_family,reported_facts,created_at')
      .eq('tax_year', 2025)
      .eq('credit_family', 'premium_tax_credit')
      .order('id', { ascending: true })
      .limit(pageSize + 1);
    if (payload.afterId) claimsQuery = claimsQuery.gt('id', payload.afterId);
    const { data: rawClaims, error: claimsError } = await claimsQuery;
    if (claimsError) throw claimsError;
    const pageRows = (rawClaims ?? []).slice(0, pageSize);
    const candidateIds = pageRows.map((row) => row.id);
    const nextCursor = rawClaims && rawClaims.length > pageSize ? pageRows.at(-1)?.id ?? null : null;
    if (candidateIds.length === 0) {
      return NextResponse.json({ claims: [], nextCursor: null, calculationPermitted: false, verifiedFactCount: 0 }, {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    const { data: successorRows, error: successorRowsError } = await admin
      .from('tax_federal_credit_claim_inventory')
      .select('id,supersedes_id')
      .in('supersedes_id', candidateIds);
    if (successorRowsError) throw successorRowsError;
    const supersededIds = new Set((successorRows ?? []).flatMap((row) => row.supersedes_id ? [row.supersedes_id] : []));
    const currentRows = pageRows.filter((row) => !supersededIds.has(row.id));
    const currentIds = currentRows.map((row) => row.id);
    if (currentIds.length === 0) {
      return NextResponse.json({ claims: [], nextCursor, calculationPermitted: false, verifiedFactCount: 0 }, {
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }

    const [artifactResult, profileResult] = await Promise.all([
      admin.from('tax_return_source_artifacts')
        .select('id,tax_profile_id,tax_year,document_id,source_record_table,source_record_id,source_kind,sha256_at_link,evidence_status,created_by')
        .eq('tax_year', 2025)
        .eq('source_record_table', 'tax_federal_credit_claim_inventory')
        .eq('source_kind', 'federal_credit')
        .eq('evidence_status', 'uploaded_needs_review')
        .in('source_record_id', currentIds),
      admin.from('tax_profiles')
        .select('id,user_id,tax_year')
        .in('id', [...new Set(currentRows.map((row) => row.tax_profile_id))]),
    ]);
    if (artifactResult.error) throw artifactResult.error;
    if (profileResult.error) throw profileResult.error;

    const profileIds = [...new Set(currentRows.map((row) => row.tax_profile_id))];
    let personalRows: Array<{
      tax_profile_id: string;
      first_name: string;
      middle_name: string | null;
      last_name: string;
      suffix: string | null;
      date_of_birth: string | null;
      ssn_last4: string | null;
    }> = [];
    let householdRows: Array<{
      id: string;
      tax_profile_id: string;
      relationship: string;
      first_name: string;
      middle_name: string | null;
      last_name: string;
      suffix: string | null;
      date_of_birth: string | null;
      ssn_last4: string | null;
    }> = [];
    if (profileIds.length > 0) {
      const [personalResult, householdResult] = await Promise.all([
        admin.from('personal_profiles')
          .select('tax_profile_id,first_name,middle_name,last_name,suffix,date_of_birth,ssn_last4')
          .in('tax_profile_id', profileIds),
        admin.from('household_members')
          .select('id,tax_profile_id,relationship,first_name,middle_name,last_name,suffix,date_of_birth,ssn_last4')
          .in('tax_profile_id', profileIds),
      ]);
      if (personalResult.error) throw personalResult.error;
      if (householdResult.error) throw householdResult.error;
      personalRows = personalResult.data ?? [];
      householdRows = householdResult.data ?? [];
    }

    const { data: reviewRows, error: reviewError } = currentIds.length === 0
      ? { data: [], error: null }
      : await admin.from('tax_phase6_claim_independent_reviews')
        .select('id,claim_id,source_artifact_id,statement_record_key,source_field,month,review_outcome,source_page,created_at')
        .eq('tax_year', 2025)
        .in('claim_id', currentIds)
        .order('review_sequence', { ascending: false });
    if (reviewError) throw reviewError;

    const artifacts = (artifactResult.data ?? []).filter((artifact) =>
      currentIds.includes(artifact.source_record_id)
      && artifact.tax_year === 2025
      && artifact.evidence_status === 'uploaded_needs_review',
    );
    const documentIds = [...new Set(artifacts.map((artifact) => artifact.document_id))];
    const { data: documents, error: documentsError } = documentIds.length === 0
      ? { data: [], error: null }
      : await admin.from('documents')
        .select('id,user_id,storage_path,checksum_sha256,file_size')
        .in('id', documentIds);
    if (documentsError) throw documentsError;

    const profilesById = new Map((profileResult.data ?? []).map((profile) => [profile.id, profile]));
    const identityOptionsByProfile = new Map<string, IndependentIdentityOption[]>();
    const personLabel = (person: {
      readonly first_name: string;
      readonly middle_name: string | null;
      readonly last_name: string;
      readonly suffix: string | null;
      readonly date_of_birth: string | null;
      readonly ssn_last4: string | null;
    }) => {
      const name = [person.first_name, person.middle_name, person.last_name, person.suffix]
        .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
        .join(' ') || 'Name not entered';
      return `${name} · DOB ${person.date_of_birth ?? 'not entered'} · SSN ending ${person.ssn_last4 ?? 'not entered'}`;
    };
    for (const person of personalRows) {
      const options = identityOptionsByProfile.get(person.tax_profile_id) ?? [];
      options.push({ personReference: { kind: 'taxpayer' }, label: `Taxpayer · ${personLabel(person)}` });
      identityOptionsByProfile.set(person.tax_profile_id, options);
    }
    for (const person of householdRows) {
      const options = identityOptionsByProfile.get(person.tax_profile_id) ?? [];
      options.push({
        personReference: { kind: 'household_member', householdMemberId: person.id },
        label: `${person.relationship.replaceAll('_', ' ')} · ${personLabel(person)}`,
      });
      identityOptionsByProfile.set(person.tax_profile_id, options);
    }
    const documentsById = new Map((documents ?? []).map((document) => [document.id, document]));
    const artifactsByClaim = new Map<string, Array<{ readonly id: string }>>();
    for (const artifact of artifacts) {
      const ownerProfile = profilesById.get(artifact.tax_profile_id);
      const claim = currentRows.find((row) => row.id === artifact.source_record_id);
      const document = documentsById.get(artifact.document_id);
      if (!ownerProfile || ownerProfile.tax_year !== 2025 || !claim
        || artifact.tax_profile_id !== claim.tax_profile_id
        || ownerProfile.user_id === actor.actorId
        || artifact.created_by !== ownerProfile.user_id
        || !document || document.user_id !== ownerProfile.user_id
        || document.checksum_sha256 !== artifact.sha256_at_link
        || !document.storage_path || document.file_size > 50 * 1024 * 1024) continue;
      const list = artifactsByClaim.get(claim.id) ?? [];
      list.push({ id: artifact.id });
      artifactsByClaim.set(claim.id, list);
    }

    const reviewsByClaim = new Map<string, Array<{
      readonly id: string;
      readonly sourceArtifactId: string;
      readonly statementRecordKey: string;
      readonly sourceField: SourceField;
      readonly month: number | null;
      readonly outcome: IndependentReviewRow['review_outcome'];
      readonly sourcePage: number | null;
      readonly createdAt: string;
    }>>();
    for (const row of reviewRows ?? []) {
      if (!currentIds.includes(row.claim_id)) continue;
      if (!isPhase6IndependentReviewSourceField(row.source_field)) continue;
      const list = reviewsByClaim.get(row.claim_id) ?? [];
      list.push({
        id: row.id,
        sourceArtifactId: row.source_artifact_id,
        statementRecordKey: row.statement_record_key,
        sourceField: row.source_field,
        month: row.month,
        outcome: row.review_outcome,
        sourcePage: row.source_page,
        createdAt: row.created_at,
      });
      reviewsByClaim.set(row.claim_id, list);
    }

    const claims = currentRows.flatMap((claim) => {
      const report = parsedReport(claim.reported_facts as Json);
      const sourceArtifacts = artifactsByClaim.get(claim.id) ?? [];
      if (!report || sourceArtifacts.length === 0) return [];
      return [{
        id: claim.id,
        createdAt: claim.created_at,
        statements: report.statements,
        identityOptions: identityOptionsByProfile.get(claim.tax_profile_id) ?? [],
        sourceArtifacts,
        reviews: reviewsByClaim.get(claim.id) ?? [],
      }];
    });

    return NextResponse.json({
      claims,
      nextCursor,
      calculationPermitted: false,
      verifiedFactCount: 0,
      reviewMeaning: 'Independent source comparison by a separately assigned reviewer. It does not approve eligibility, tax treatment, or calculation use.',
      reviewerRole: actor.role,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  },
);

export const POST = withApiSecurity(
  {
    requireAuth: true,
    schema: postSchema,
    rateLimit: { max: 20, windowMs: 60_000 },
  },
  async (_req, { payload }) => {
    const actor = await authorizeTaxReviewer();
    if (isNextResponse(actor)) return actor;
    if (!requireServiceKey()) return jsonError('Server-side tax review is unavailable.', 503);

    const admin = createAdminClient();
    const { data: claim, error: claimError } = await admin
      .from('tax_federal_credit_claim_inventory')
      .select('id,tax_profile_id,tax_year,credit_family,reported_facts')
      .eq('id', payload.claimId)
      .eq('tax_year', payload.taxYear)
      .eq('credit_family', 'premium_tax_credit')
      .maybeSingle();
    if (claimError) throw claimError;
    if (!claim) return jsonError('The selected review claim is unavailable.', 404);

    const ownerProfile = await loadProfile(admin, claim.tax_profile_id);
    if (!ownerProfile || ownerProfile.user_id === actor.actorId) {
      return jsonError('An independent reviewer must review a different account owner’s claim.', 403);
    }
    const { data: successors, error: successorError } = await isCurrentClaimQuery(admin, claim.id, ownerProfile.id);
    if (successorError) throw successorError;
    if (successors) return jsonError('Only the current claim revision can be reviewed.', 409);

    const report = parsedReport(claim.reported_facts as Json);
    if (!report) return jsonError('The selected claim has no valid structured 2025 Form 1095-A report.', 409);
    const statement = report.statements.find((item) => item.statementRecordKey === payload.statementRecordKey);
    if (!statement) return jsonError('The selected statement is not part of this claim revision.', 404);
    const reportedValue = phase6ReportSourceFieldValue(statement, payload.sourceField, payload.month);
    if (reportedValue === undefined) return jsonError('The selected Form 1095-A field and month are unavailable.', 409);

    const linked = await resolveLinkedDocument(admin, {
      claimId: claim.id,
      sourceArtifactId: payload.sourceArtifactId,
      ownerProfile,
    });
    if (!linked) return jsonError('The selected private document is not valid for this claim and owner.', 404);
    const sourceSha256 = linked.artifact.sha256_at_link;
    if (sourceSha256 !== linked.document.checksum_sha256
      || !await verifyLinkedBytes(admin, linked.document.storage_path, sourceSha256)) {
      return jsonError('The document bytes no longer match the immutable source digest.', 409);
    }

    let normalizedObservedValue: Phase6ReportedReviewValue | null = payload.observedValue;
    if (payload.sourceField === 'part_i_policy_number_sha256' && typeof payload.observedValue === 'string') {
      normalizedObservedValue = createHash('sha256')
        .update(payload.observedValue.trim().toUpperCase())
        .digest('hex');
    }
    const reviewOutcome = payload.unableToReconcile
      ? 'reviewer_unable_to_reconcile'
      : phase6ReportedValuesEqual(reportedValue, normalizedObservedValue)
        ? 'reviewer_matches_source'
        : 'reviewer_conflicts_with_source';
    const { data: savedReview, error: insertError } = await admin
      .from('tax_phase6_claim_independent_reviews')
      .insert({
        tax_profile_id: ownerProfile.id,
        tax_year: 2025,
        claim_id: claim.id,
        source_artifact_id: linked.artifact.id,
        statement_record_key: payload.statementRecordKey,
        source_field: payload.sourceField,
        month: payload.month,
        reported_value_sha256: phase6ReportedValueDigest({
          claimId: claim.id,
          statementRecordKey: payload.statementRecordKey,
          sourceField: payload.sourceField,
          month: payload.month,
          value: reportedValue,
        }),
        observed_value_sha256: payload.unableToReconcile
          ? null
          : phase6ReportedValueDigest({
            claimId: claim.id,
            statementRecordKey: payload.statementRecordKey,
            sourceField: payload.sourceField,
            month: payload.month,
            value: normalizedObservedValue,
          }),
        source_document_sha256: sourceSha256,
        source_page: payload.sourcePage,
        review_outcome: reviewOutcome,
        reviewer_role: actor.role,
        reviewed_by: actor.actorId,
      })
      .select('id,review_sequence,claim_id,source_artifact_id,statement_record_key,source_field,month,review_outcome,source_page,created_at')
      .single();
    if (insertError?.code === 'P0001' || insertError?.code === '23503' || insertError?.code === '23514') {
      return jsonError('The review does not satisfy the owner, year, claim, source, or independent-review contract.', 409);
    }
    if (insertError) throw insertError;

    return NextResponse.json({
      saved: true,
      review: {
        id: savedReview.id,
        claimId: savedReview.claim_id,
        sourceArtifactId: savedReview.source_artifact_id,
        statementRecordKey: savedReview.statement_record_key,
        sourceField: savedReview.source_field,
        month: savedReview.month,
        outcome: savedReview.review_outcome,
        sourcePage: savedReview.source_page,
        createdAt: savedReview.created_at,
      },
      calculationPermitted: false,
      verifiedFactCount: 0,
    }, { status: 201, headers: { 'Cache-Control': 'private, no-store' } });
  },
);
