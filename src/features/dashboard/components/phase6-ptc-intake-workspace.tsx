'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  blankPtcStatement,
  buildPhase6PtcReportedFacts,
  ptcDraftsFromStatements,
  type CoveredIndividualDraft,
  type CurrentV3ReportedStatement,
  type CurrentV4ReportedStatement,
  type PartIDraft,
  type PtcIdentityOption,
  type ReportedAmountField,
  type ReportedStatement,
  type StatementDraft,
} from '@/features/dashboard/services/phase6-ptc-intake-adapter';
import {
  phase6PartIIReviewField,
  phase6ReportSourceFieldValue,
  type Phase6IndependentReviewSourceField,
} from '@/engines/tax/accuracy/phase6-independent-review-contract';
import type { DashboardTaxYear } from '@/features/dashboard/utils/dashboard-tax-year';

type ReviewOutcome = 'taxpayer_matches_source' | 'taxpayer_conflicts_with_source' | 'taxpayer_unable_to_reconcile';
type ReviewStatus = 'current' | 'stale' | 'superseded';
type SourceField = Phase6IndependentReviewSourceField | 'supersedes_statement';

interface ClaimOption {
  readonly id: string;
  readonly claimKey: string;
  readonly supersedesId: string | null;
  readonly createdAt: string;
  readonly isCurrentRevision: boolean;
  readonly statements: readonly ReportedStatement[];
}

interface ClaimReview {
  readonly id: string;
  readonly claimId: string;
  readonly sourceArtifactId: string;
  readonly statementRecordKey: string;
  readonly sourceField: SourceField;
  readonly month: number | null;
  readonly outcome: ReviewOutcome;
  readonly createdAt: string;
  readonly reviewStatus: ReviewStatus;
}

interface DocumentOption {
  readonly id: string;
  readonly file_name: string;
  readonly file_type: string;
  readonly created_at: string;
}

interface SourceArtifactOption {
  readonly id: string;
  readonly document_id: string;
  readonly source_record_table: 'tax_federal_credit_claim_inventory';
  readonly source_record_id: string;
  readonly source_kind: 'federal_credit';
  readonly page_locator: string | null;
  readonly evidence_status: 'uploaded_needs_review';
  readonly created_at: string;
}

interface WorkspacePage {
  readonly claims: readonly ClaimOption[];
  readonly reviews: readonly ClaimReview[];
  readonly nextPage: number | null;
  readonly blockers: readonly string[];
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

interface DocumentsPage {
  readonly documents: readonly DocumentOption[];
  readonly nextPage: number | null;
}

interface ArtifactsPage {
  readonly artifacts: readonly SourceArtifactOption[];
  readonly nextPage: number | null;
}

interface IdentityOptionsPage {
  readonly identityOptions: readonly PtcIdentityOption[];
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

const TAX_YEAR = 2025;
const AMOUNT_FIELDS: readonly { readonly key: ReportedAmountField; readonly label: string }[] = [
  { key: 'columnAEnrollmentPremiumDollars', label: 'Column A — enrollment premiums' },
  { key: 'columnBSLCSPPremiumDollars', label: 'Column B — second lowest cost Silver plan' },
  { key: 'columnCAdvancePremiumTaxCreditDollars', label: 'Column C — advance premium tax credit' },
];
const SOURCE_FIELDS: readonly { readonly value: SourceField; readonly label: string }[] = [
  { value: 'form_status', label: 'Statement status' },
  { value: 'supersedes_statement', label: 'Statement being corrected or voided' },
  { value: 'monthly_column_a', label: 'Monthly column A' },
  { value: 'monthly_column_b', label: 'Monthly column B' },
  { value: 'monthly_column_c', label: 'Monthly column C' },
  { value: 'annual_column_a', label: 'Annual column A' },
  { value: 'annual_column_b', label: 'Annual column B' },
  { value: 'annual_column_c', label: 'Annual column C' },
];
const PART_I_SOURCE_FIELDS: readonly { readonly value: Phase6IndependentReviewSourceField; readonly label: string }[] = [
  { value: 'part_i_marketplace_identifier_status', label: 'Part I Marketplace identifier status' },
  { value: 'part_i_marketplace_identifier_value', label: 'Part I Marketplace identifier' },
  { value: 'part_i_policy_number_status', label: 'Part I policy number status' },
  { value: 'part_i_policy_number_sha256', label: 'Part I policy number (fingerprint only)' },
  { value: 'part_i_issuer_name_status', label: 'Part I issuer name status' },
  { value: 'part_i_issuer_name_value', label: 'Part I issuer name' },
  { value: 'part_i_recipient_status', label: 'Part I recipient status' },
  { value: 'part_i_recipient_person_reference', label: 'Part I recipient profile link' },
  { value: 'part_i_recipient_identity_column', label: 'Part I recipient identity column' },
  { value: 'part_i_spouse_status', label: 'Part I spouse status' },
  { value: 'part_i_spouse_person_reference', label: 'Part I spouse profile link' },
  { value: 'part_i_spouse_identity_column', label: 'Part I spouse identity column' },
  { value: 'part_i_policy_start_date_status', label: 'Part I policy start date status' },
  { value: 'part_i_policy_start_date_value', label: 'Part I policy start date' },
  { value: 'part_i_policy_termination_date_status', label: 'Part I policy termination date status' },
  { value: 'part_i_policy_termination_date_value', label: 'Part I policy termination date' },
  { value: 'part_i_recipient_address_status', label: 'Part I recipient address status' },
  { value: 'part_ii_continuation_status', label: 'Part II continuation-page status' },
];
const PART_I_V4_SOURCE_FIELDS: readonly { readonly value: Phase6IndependentReviewSourceField; readonly label: string }[] = [
  { value: 'part_i_marketplace_identifier_status', label: 'Part I line 1 Marketplace identifier status' },
  { value: 'part_i_marketplace_identifier_value', label: 'Part I line 1 Marketplace identifier' },
  { value: 'part_i_policy_number_status', label: 'Part I line 2 policy number status' },
  { value: 'part_i_policy_number_sha256', label: 'Part I line 2 policy number fingerprint' },
  { value: 'part_i_issuer_name_status', label: 'Part I line 3 issuer name status' },
  { value: 'part_i_issuer_name_value', label: 'Part I line 3 issuer name' },
  { value: 'part_i_recipient_name_status', label: 'Part I line 4 recipient name status' },
  { value: 'part_i_recipient_person_reference', label: 'Part I recipient profile link' },
  { value: 'part_i_recipient_ssn_status', label: 'Part I line 5 recipient SSN status' },
  { value: 'part_i_recipient_date_of_birth_status', label: 'Part I line 6 recipient birth-date status' },
  { value: 'part_i_spouse_name_status', label: 'Part I line 7 spouse name status' },
  { value: 'part_i_spouse_person_reference', label: 'Part I spouse profile link' },
  { value: 'part_i_spouse_ssn_status', label: 'Part I line 8 spouse SSN status' },
  { value: 'part_i_spouse_date_of_birth_status', label: 'Part I line 9 spouse birth-date status' },
  { value: 'part_i_policy_start_date_status', label: 'Part I line 10 policy start status' },
  { value: 'part_i_policy_start_date_value', label: 'Part I line 10 policy start date' },
  { value: 'part_i_policy_termination_date_status', label: 'Part I line 11 policy termination status' },
  { value: 'part_i_policy_termination_date_value', label: 'Part I line 11 policy termination date' },
  { value: 'part_i_street_address_status', label: 'Part I line 12 street-address status' },
  { value: 'part_i_city_status', label: 'Part I line 13 city status' },
  { value: 'part_i_state_or_province_status', label: 'Part I line 14 state/province status' },
  { value: 'part_i_country_and_postal_code_status', label: 'Part I line 15 country/postal-code status' },
  { value: 'part_ii_continuation_status', label: 'Part II additional-page status' },
];
const OUTCOMES: readonly { readonly value: ReviewOutcome; readonly label: string }[] = [
  { value: 'taxpayer_matches_source', label: 'I compared it and it matches this source' },
  { value: 'taxpayer_conflicts_with_source', label: 'It conflicts with this source' },
  { value: 'taxpayer_unable_to_reconcile', label: 'I could not reconcile it' },
];

function emptyCoveredPersonPage() {
  return Array.from({ length: 5 }, (_, index) => ({
    lineNumber: 16 + index,
    lineStatus: 'not_reviewed' as const,
    personReference: '',
    ssnStatus: 'not_reviewed' as const,
    dateOfBirthStatus: 'not_reviewed' as const,
    coverageStartDate: '',
    coverageTerminationDate: '',
  }));
}

async function readJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  const payload = await response.json() as T & { error?: string | { message?: string } };
  if (!response.ok) {
    const message = typeof payload.error === 'string' ? payload.error : payload.error?.message;
    throw new Error(message ?? 'The Phase 6 request failed.');
  }
  return payload;
}

async function readAllPages<T>(
  endpoint: string,
  key: 'claims' | 'documents' | 'artifacts',
): Promise<{ readonly rows: readonly T[]; readonly blockers: readonly string[]; readonly reviews: readonly ClaimReview[] }> {
  const rows: T[] = [];
  const blockers = new Set<string>();
  const reviews: ClaimReview[] = [];
  let page: number | null = 0;
  while (page !== null) {
    const separator = endpoint.includes('?') ? '&' : '?';
    const response = key === 'claims'
      ? await readJson<WorkspacePage>(`${endpoint}${separator}page=${page}`)
      : key === 'documents'
        ? await readJson<DocumentsPage>(`${endpoint}${separator}page=${page}`)
        : await readJson<ArtifactsPage>(`${endpoint}${separator}page=${page}`);
    if (key === 'claims') {
      const result = response as WorkspacePage;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0) {
        throw new Error('Phase 6 source review cannot verify facts or authorize tax calculations.');
      }
      if (!Array.isArray(result.claims) || !Array.isArray(result.reviews)) {
        throw new Error('The Phase 6 claim response had an invalid shape.');
      }
      rows.push(...(result.claims as unknown as T[]));
      reviews.push(...result.reviews);
      result.blockers.forEach((blocker) => blockers.add(blocker));
    } else if (key === 'documents') {
      const result = response as DocumentsPage;
      if (!Array.isArray(result.documents)) throw new Error('The source document response had an invalid shape.');
      rows.push(...(result.documents as unknown as T[]));
      page = result.nextPage;
      continue;
    } else {
      const result = response as ArtifactsPage;
      if (!Array.isArray(result.artifacts)) throw new Error('The linked source response had an invalid shape.');
      rows.push(...(result.artifacts as unknown as T[]));
      page = result.nextPage;
      continue;
    }
    page = (response as WorkspacePage).nextPage;
  }
  return { rows, blockers: [...blockers], reviews };
}

function reportValue(statement: ReportedStatement | undefined, field: SourceField, month: number | null): string {
  if (!statement) return 'Not available';
  if (field === 'supersedes_statement') return statement.supersedesStatementRecordKey ?? 'None';
  if (field === 'part_i_policy_number_sha256') {
    const value = phase6ReportSourceFieldValue(statement, field, month);
    return value ? 'Policy number fingerprint recorded; source value hidden' : 'Blank on report';
  }
  const sharedValue = phase6ReportSourceFieldValue(statement, field, month);
  if (sharedValue !== undefined) {
    if (sharedValue === null) return 'Blank on report';
    if (typeof sharedValue === 'object') {
      return sharedValue.kind === 'taxpayer'
        ? 'Taxpayer profile reference'
        : sharedValue.kind === 'unmapped'
          ? 'Unmapped profile reference'
          : 'Household profile reference';
    }
    return String(sharedValue);
  }
  switch (field) {
    case 'form_status': return statement.formStatus;
    case 'monthly_column_a': return String(statement.monthlyAmounts.find((item) => item.month === month)?.columnAEnrollmentPremiumDollars ?? 'Blank on report');
    case 'monthly_column_b': return String(statement.monthlyAmounts.find((item) => item.month === month)?.columnBSLCSPPremiumDollars ?? 'Blank on report');
    case 'monthly_column_c': return String(statement.monthlyAmounts.find((item) => item.month === month)?.columnCAdvancePremiumTaxCreditDollars ?? 'Blank on report');
    case 'annual_column_a': return String(statement.annualTotals.columnAEnrollmentPremiumDollars ?? 'Blank on report');
    case 'annual_column_b': return String(statement.annualTotals.columnBSLCSPPremiumDollars ?? 'Blank on report');
    case 'annual_column_c': return String(statement.annualTotals.columnCAdvancePremiumTaxCreditDollars ?? 'Blank on report');
  }
  return 'Not available';
}

function isMonthlyField(field: SourceField): boolean {
  return field.startsWith('monthly_');
}

function outcomeText(outcome: ReviewOutcome): string {
  return OUTCOMES.find((option) => option.value === outcome)?.label ?? outcome;
}

function isV3Statement(statement: ReportedStatement): statement is CurrentV3ReportedStatement {
  return 'partI' in statement && !('recipientAddress' in statement.partI);
}

function isV4Statement(statement: ReportedStatement): statement is CurrentV4ReportedStatement {
  return 'partI' in statement && 'recipientAddress' in statement.partI;
}

function hasPartI(statement: ReportedStatement): statement is CurrentV3ReportedStatement | CurrentV4ReportedStatement {
  return 'partI' in statement;
}

function partIIReviewFields(line: number, sheetNumber: number | undefined, includeIdentityColumnStatuses: boolean) {
  const fields: { readonly value: Phase6IndependentReviewSourceField; readonly label: string }[] = [
    { value: phase6PartIIReviewField(line, 'line_status', sheetNumber), label: `Part II ${sheetNumber ? `page ${sheetNumber}` : 'primary page'} line ${line}: column A name status` },
    { value: phase6PartIIReviewField(line, 'person_reference', sheetNumber), label: `Part II ${sheetNumber ? `page ${sheetNumber}` : 'primary page'} line ${line}: identity link` },
  ];
  if (includeIdentityColumnStatuses) {
    fields.push(
      { value: phase6PartIIReviewField(line, 'ssn_status', sheetNumber), label: `Part II ${sheetNumber ? `page ${sheetNumber}` : 'primary page'} line ${line}: column B SSN status` },
      { value: phase6PartIIReviewField(line, 'date_of_birth_status', sheetNumber), label: `Part II ${sheetNumber ? `page ${sheetNumber}` : 'primary page'} line ${line}: column C birth-date status` },
    );
  }
  fields.push(
    { value: phase6PartIIReviewField(line, 'coverage_start_date', sheetNumber), label: `Part II ${sheetNumber ? `page ${sheetNumber}` : 'primary page'} line ${line}: column D coverage start` },
    { value: phase6PartIIReviewField(line, 'coverage_termination_date', sheetNumber), label: `Part II ${sheetNumber ? `page ${sheetNumber}` : 'primary page'} line ${line}: column E coverage termination` },
  );
  return fields;
}

export function Phase6PtcIntakeWorkspace({ taxYear }: { readonly taxYear: DashboardTaxYear }) {
  if (taxYear !== 2025) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Marketplace premium tax credit review · {taxYear}</CardTitle>
          <CardDescription>
            The Phase 6 Form 1095-A source-intake and independent-review workflow is implemented for 2025 only. No claim or source rows were loaded for this year.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p role="status" className="text-sm text-muted-foreground">
            Premium tax credit facts for {taxYear} remain not determined in this workflow. This does not establish whether a claim is eligible.
          </p>
        </CardContent>
      </Card>
    );
  }

  return <Phase6Ptc2025IntakeWorkspace />;
}

function Phase6Ptc2025IntakeWorkspace() {
  const [statements, setStatements] = useState<readonly StatementDraft[]>([blankPtcStatement()]);
  const [claims, setClaims] = useState<readonly ClaimOption[]>([]);
  const [reviews, setReviews] = useState<readonly ClaimReview[]>([]);
  const [documents, setDocuments] = useState<readonly DocumentOption[]>([]);
  const [artifacts, setArtifacts] = useState<readonly SourceArtifactOption[]>([]);
  const [identityOptions, setIdentityOptions] = useState<readonly PtcIdentityOption[]>([]);
  const [reviewBlockers, setReviewBlockers] = useState<readonly string[]>([]);
  const [selectedClaimId, setSelectedClaimId] = useState('');
  const [selectedStatementKey, setSelectedStatementKey] = useState('');
  const [sourceField, setSourceField] = useState<SourceField>('monthly_column_a');
  const [month, setMonth] = useState(1);
  const [documentId, setDocumentId] = useState('');
  const [pageLocator, setPageLocator] = useState('');
  const [outcome, setOutcome] = useState<ReviewOutcome | ''>('');
  const [claimKey, setClaimKey] = useState<string | null>(null);
  const [supersedesId, setSupersedesId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingClaim, setSavingClaim] = useState(false);
  const [savingReview, setSavingReview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    try {
      const [claimResult, documentResult, artifactResult, identityResult] = await Promise.all([
        readAllPages<ClaimOption>(`/api/tax-accuracy/federal-return/phase6-source-reviews?taxYear=${TAX_YEAR}`, 'claims'),
        readAllPages<DocumentOption>('/api/documents', 'documents'),
        readAllPages<SourceArtifactOption>(`/api/tax-accuracy/federal-return/source-artifacts?taxYear=${TAX_YEAR}`, 'artifacts'),
        readJson<IdentityOptionsPage>(`/api/profile/phase1-facts?taxYear=${TAX_YEAR}`).catch(() => ({
          identityOptions: [],
          calculationPermitted: false as const,
          verifiedFactCount: 0 as const,
        })),
      ]);
      setClaims(claimResult.rows);
      setReviews(claimResult.reviews);
      setDocuments(documentResult.rows);
      setArtifacts(artifactResult.rows);
      setIdentityOptions(identityResult.identityOptions);
      setReviewBlockers([
        ...claimResult.blockers,
        ...(identityResult.identityOptions.length === 0
          ? ['Taxpayer and household identity links could not be loaded. Part II entries must remain unmapped or unresolved until the 2025 profile is available.']
          : []),
      ]);
      setSelectedClaimId((current) => current || claimResult.rows.find((claim) => claim.isCurrentRevision)?.id || '');
      setDocumentId((current) => current || documentResult.rows[0]?.id || '');
    } catch (cause) {
      setClaims([]);
      setReviews([]);
      setDocuments([]);
      setArtifacts([]);
      setIdentityOptions([]);
      setError(cause instanceof Error ? cause.message : 'Phase 6 reported claims could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadWorkspace(), 0);
    return () => window.clearTimeout(timer);
  }, [loadWorkspace]);

  const selectedClaim = claims.find((claim) => claim.id === selectedClaimId);
  const selectedStatement = selectedClaim?.statements.find((statement) => statement.statementRecordKey === selectedStatementKey)
    ?? selectedClaim?.statements[0];
  const selectedDocument = documents.find((document) => document.id === documentId);
  const visibleReviews = reviews
    .filter((review) => review.claimId === selectedClaim?.id)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));

  const updateStatement = (draftId: string, update: (statement: StatementDraft) => StatementDraft) => {
    setStatements((current) => current.map((statement) => statement.draftId === draftId ? update(statement) : statement));
  };

  const updateCoveredIndividual = (
    draftId: string,
    lineNumber: number,
    update: (individual: CoveredIndividualDraft) => CoveredIndividualDraft,
    sheetNumber = 1,
  ) => {
    updateStatement(draftId, (statement) => ({
      ...statement,
      ...(sheetNumber === 1
        ? { coveredIndividuals: statement.coveredIndividuals.map((individual) =>
          individual.lineNumber === lineNumber ? update(individual) : individual,
        ) }
        : { continuationSheets: statement.continuationSheets.map((sheet) => sheet.sheetNumber === sheetNumber
          ? { ...sheet, coveredIndividuals: sheet.coveredIndividuals.map((individual) =>
            individual.lineNumber === lineNumber ? update(individual) : individual,
          ) }
          : sheet) }),
    }));
  };

  const addOriginal = () => {
    const draftId = `draft-${crypto.randomUUID()}`;
    const chainId = `chain-${crypto.randomUUID()}`;
    setStatements((current) => current.length >= 25 ? current : [...current, blankPtcStatement(draftId, chainId)]);
  };

  const addCorrection = (parent: StatementDraft, formStatus: 'corrected' | 'void') => {
    const hasSuccessor = statements.some((statement) => statement.supersedesDraftId === parent.draftId);
    if (hasSuccessor || parent.formStatus === 'void' || statements.length >= 25) return;
    const draftId = `draft-${crypto.randomUUID()}`;
    setStatements((current) => [...current, {
      ...parent,
      draftId,
      partI: { ...parent.partI, policyNumber: { ...parent.partI.policyNumber, value: '' } },
      formStatus,
      supersedesDraftId: parent.draftId,
      ...(formStatus === 'void' ? {
        monthlyAmounts: parent.monthlyAmounts.map((month) => ({
          ...month,
          columnAEnrollmentPremiumDollars: '',
          columnBSLCSPPremiumDollars: '',
          columnCAdvancePremiumTaxCreditDollars: '',
        })),
        annualTotals: {
          columnAEnrollmentPremiumDollars: '',
          columnBSLCSPPremiumDollars: '',
          columnCAdvancePremiumTaxCreditDollars: '',
        },
      } : {}),
    }]);
  };

  const addContinuationSheet = (draftId: string) => {
    updateStatement(draftId, (statement) => {
      if (statement.continuationSheets.length >= 24) return statement;
      const sheetNumber = statement.continuationSheets.length + 2;
      return {
        ...statement,
        partIIContinuationStatus: 'present',
        continuationSheets: [...statement.continuationSheets, { sheetNumber, coveredIndividuals: emptyCoveredPersonPage() }],
      };
    });
  };

  const removeContinuationSheet = (draftId: string, sheetNumber: number) => {
    updateStatement(draftId, (statement) => {
      const continuationSheets = statement.continuationSheets
        .filter((sheet) => sheet.sheetNumber !== sheetNumber)
        .map((sheet, index) => ({ ...sheet, sheetNumber: index + 2 }));
      return {
        ...statement,
        continuationSheets,
        partIIContinuationStatus: continuationSheets.length > 0 ? 'present' : 'none',
      };
    });
  };

  const changeContinuationStatus = (draftId: string, status: StatementDraft['partIIContinuationStatus']) => {
    updateStatement(draftId, (statement) => ({
      ...statement,
      partIIContinuationStatus: status,
      continuationSheets: status === 'present'
        ? statement.continuationSheets.length > 0
          ? statement.continuationSheets
          : [{ sheetNumber: 2, coveredIndividuals: emptyCoveredPersonPage() }]
        : [],
    }));
  };

  const reviseClaim = (claim: ClaimOption) => {
    if (!claim.isCurrentRevision) return;
    setStatements(ptcDraftsFromStatements(claim.statements));
    setClaimKey(claim.claimKey);
    setSupersedesId(claim.id);
    setNotice('Editing a new claim revision. The earlier revision will remain in the record.');
  };

  const startNewClaim = () => {
    setStatements([blankPtcStatement(`draft-${crypto.randomUUID()}`, `chain-${crypto.randomUUID()}`)]);
    setClaimKey(null);
    setSupersedesId(null);
    setNotice(null);
    setError(null);
  };

  const submitClaim = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingClaim(true);
    setError(null);
    setNotice(null);
    try {
      const reportedForm1095AFacts = await buildPhase6PtcReportedFacts(statements);
      const saved = await readJson<{
        saved: true;
        claimId: string;
        factStatus: 'reported_needs_review';
        calculationPermitted: false;
      }>('/api/tax-accuracy/federal-return', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear: TAX_YEAR,
          claimKey: claimKey ?? crypto.randomUUID(),
          ...(supersedesId ? { supersedesId } : {}),
          creditFamily: 'premium_tax_credit',
          reportedFacts: { form1095AReportedFacts: reportedForm1095AFacts },
        }),
      });
      if (saved.factStatus !== 'reported_needs_review' || saved.calculationPermitted !== false) {
        throw new Error('The saved report did not preserve the Phase 6 review-only status.');
      }
      setClaimKey(null);
      setSupersedesId(null);
      setNotice('Saved as reported and needing review. This claim is not verified and is not used in a tax calculation.');
      setLoading(true);
      await loadWorkspace();
      setSelectedClaimId(saved.claimId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The reported Form 1095-A facts could not be saved.');
    } finally {
      setSavingClaim(false);
    }
  };

  const openSourceDocument = () => {
    if (!selectedDocument) return;
    const openedWindow = window.open('about:blank', '_blank');
    if (!openedWindow) {
      setError('Allow a new tab to open this private document.');
      return;
    }
    openedWindow.opener = null;
    openedWindow.document.title = `Opening ${selectedDocument.file_name}`;
    openedWindow.document.body.textContent = 'Checking document access…';
    void readJson<{ signedUrl: string }>('/api/documents/signed-download', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documentId: selectedDocument.id }),
    }).then(({ signedUrl }) => {
      openedWindow.location.replace(signedUrl);
    }).catch((cause: unknown) => {
      openedWindow.close();
      setError(cause instanceof Error ? cause.message : 'The private source document could not be opened.');
    });
  };

  const submitReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedClaim || !selectedClaim.isCurrentRevision || !selectedStatement || !selectedDocument || !outcome || savingReview) return;
    setSavingReview(true);
    setError(null);
    setNotice(null);
    try {
      const normalizedLocator = pageLocator.trim();
      let artifact = artifacts.find((candidate) => candidate.document_id === documentId
        && candidate.source_record_id === selectedClaim.id
        && candidate.source_kind === 'federal_credit'
        && candidate.page_locator === (normalizedLocator || null));
      if (!artifact) {
        const linked = await readJson<{ artifact: SourceArtifactOption; calculationPermitted: false; verifiedFactCount: 0 }>(
          '/api/tax-accuracy/federal-return/source-artifacts',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              taxYear: TAX_YEAR,
              documentId: selectedDocument.id,
              sourceKind: 'federal_credit',
              sourceRecordTable: 'tax_federal_credit_claim_inventory',
              sourceRecordId: selectedClaim.id,
              pageLocator: normalizedLocator || null,
            }),
          },
        );
        if (linked.calculationPermitted !== false || linked.verifiedFactCount !== 0) {
          throw new Error('Linking a source document cannot verify facts or authorize tax calculations.');
        }
        artifact = linked.artifact;
        setArtifacts((current) => [artifact as SourceArtifactOption, ...current]);
      }

      const saved = await readJson<{
        review: ClaimReview;
        calculationPermitted: false;
        verifiedFactCount: 0;
      }>('/api/tax-accuracy/federal-return/phase6-source-reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear: TAX_YEAR,
          claimId: selectedClaim.id,
          sourceArtifactId: artifact.id,
          statementRecordKey: selectedStatement.statementRecordKey,
          sourceField: activeReviewField,
          month: isMonthlyField(activeReviewField) ? month : null,
          reviewOutcome: outcome,
        }),
      });
      if (saved.calculationPermitted !== false || saved.verifiedFactCount !== 0) {
        throw new Error('A source comparison cannot verify facts or authorize tax calculations.');
      }
      setReviews((current) => [
        ...current.map((review) => review.claimId === selectedClaim.id
          && review.statementRecordKey === selectedStatement.statementRecordKey
          && review.sourceField === activeReviewField
          && review.month === (isMonthlyField(activeReviewField) ? month : null)
          && review.reviewStatus === 'current'
          ? { ...review, reviewStatus: 'superseded' as const }
          : review),
        saved.review,
      ]);
      setNotice('Your comparison was saved as an owner attestation. It does not verify the Form 1095-A or change the tax calculation.');
      setOutcome('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Form 1095-A source comparison could not be saved.');
    } finally {
      setSavingReview(false);
    }
  };

  const updateMonthlyAmount = (draftId: string, monthNumber: number, field: ReportedAmountField, value: string) => {
    updateStatement(draftId, (statement) => ({
      ...statement,
      monthlyAmounts: statement.monthlyAmounts.map((row) => row.month === monthNumber ? { ...row, [field]: value } : row),
    }));
  };

  const updatePartI = (draftId: string, update: (partI: PartIDraft) => PartIDraft) => {
    updateStatement(draftId, (statement) => ({ ...statement, partI: update(statement.partI) }));
  };

  const renderCoveredPersonPage = (
    draftId: string,
    individuals: readonly CoveredIndividualDraft[],
    sheetNumber: number,
  ) => (
    <div className="space-y-3">
      {individuals.map((individual) => (
        <div key={`${sheetNumber}-${individual.lineNumber}`} className="grid gap-3 rounded-md border p-3 md:grid-cols-4">
          <p className="self-center text-sm font-medium">Line {individual.lineNumber}</p>
          <label className="grid gap-1 text-sm">
            <span>Column A name status</span>
            <select
              className="h-9 rounded-md border bg-background px-2"
              value={individual.lineStatus}
              onChange={(event) => {
                const lineStatus = event.target.value as CoveredIndividualDraft['lineStatus'];
                updateCoveredIndividual(draftId, individual.lineNumber, (current) => ({
                  ...current,
                  lineStatus,
                  personReference: lineStatus === 'person_reported'
                    || current.ssnStatus === 'reported'
                    || current.dateOfBirthStatus === 'reported' ? current.personReference : '',
                }), sheetNumber);
              }}
            >
              <option value="not_reviewed">Not checked</option>
              <option value="blank">Blank on form</option>
              <option value="person_reported">Person reported</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>Column B SSN status</span>
            <select className="h-9 rounded-md border bg-background px-2" value={individual.ssnStatus}
              onChange={(event) => {
                const ssnStatus = event.target.value as CoveredIndividualDraft['ssnStatus'];
                updateCoveredIndividual(draftId, individual.lineNumber, (current) => ({
                  ...current,
                  ssnStatus,
                  dateOfBirthStatus: ssnStatus === 'reported' && current.dateOfBirthStatus === 'reported' ? 'blank' : current.dateOfBirthStatus,
                  personReference: ssnStatus === 'reported' || current.lineStatus === 'person_reported' || current.dateOfBirthStatus === 'reported'
                    ? current.personReference : '',
                }), sheetNumber);
              }}>
              <option value="not_reviewed">Not checked</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            <span>Column C date-of-birth status</span>
            <select className="h-9 rounded-md border bg-background px-2" value={individual.dateOfBirthStatus}
              onChange={(event) => {
                const dateOfBirthStatus = event.target.value as CoveredIndividualDraft['dateOfBirthStatus'];
                updateCoveredIndividual(draftId, individual.lineNumber, (current) => ({
                  ...current,
                  dateOfBirthStatus,
                  ssnStatus: dateOfBirthStatus === 'reported' && current.ssnStatus === 'reported' ? 'blank' : current.ssnStatus,
                  personReference: dateOfBirthStatus === 'reported' || current.lineStatus === 'person_reported' || current.ssnStatus === 'reported'
                    ? current.personReference : '',
                }), sheetNumber);
              }}>
              <option value="not_reviewed">Not checked</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
            </select>
          </label>
          {(individual.lineStatus === 'person_reported' || individual.ssnStatus === 'reported' || individual.dateOfBirthStatus === 'reported') && (
            <>
              <label className="grid gap-1 text-sm">
                <span>Profile person or unmapped</span>
                <select
                  className="h-9 rounded-md border bg-background px-2"
                  value={individual.personReference}
                  onChange={(event) => updateCoveredIndividual(draftId, individual.lineNumber, (current) => ({
                    ...current,
                    personReference: event.target.value,
                  }), sheetNumber)}
                >
                  <option value="">Choose after comparing identity</option>
                  {identityOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  <option value="unmapped">Person is not in this tax profile</option>
                </select>
              </label>
            </>
          )}
          <div className="grid gap-2 sm:grid-cols-2 md:col-span-4">
            <label className="grid gap-1 text-sm">
              <span>Coverage start date (column D)</span>
              <input className="h-9 rounded-md border bg-background px-2" type="date" value={individual.coverageStartDate}
                onChange={(event) => updateCoveredIndividual(draftId, individual.lineNumber, (current) => ({ ...current, coverageStartDate: event.target.value }), sheetNumber)} />
            </label>
            <label className="grid gap-1 text-sm">
              <span>Coverage termination date (column E)</span>
              <input className="h-9 rounded-md border bg-background px-2" type="date" value={individual.coverageTerminationDate}
                onChange={(event) => updateCoveredIndividual(draftId, individual.lineNumber, (current) => ({ ...current, coverageTerminationDate: event.target.value }), sheetNumber)} />
            </label>
          </div>
        </div>
      ))}
    </div>
  );

  const currentClaims = claims.filter((claim) => claim.isCurrentRevision);
  const reviewFields: readonly { readonly value: SourceField; readonly label: string }[] = selectedStatement
    ? [
      ...SOURCE_FIELDS,
      ...(isV4Statement(selectedStatement) ? PART_I_V4_SOURCE_FIELDS : isV3Statement(selectedStatement) ? PART_I_SOURCE_FIELDS : []),
      ...('coveredIndividuals' in selectedStatement ? ([16, 17, 18, 19, 20] as const).flatMap((line) =>
        partIIReviewFields(line, undefined, isV4Statement(selectedStatement))) : []),
      ...(hasPartI(selectedStatement) ? selectedStatement.continuationSheets.flatMap((sheet) =>
        ([16, 17, 18, 19, 20] as const).flatMap((line) =>
          partIIReviewFields(line, sheet.sheetNumber, isV4Statement(selectedStatement)))) : []),
    ]
    : SOURCE_FIELDS;
  const activeReviewField = reviewFields.some((field) => field.value === sourceField)
    ? sourceField
    : reviewFields[0]?.value ?? 'monthly_column_a';
  const selectedReviewFieldLabel = reviewFields.find((field) => field.value === activeReviewField)?.label ?? activeReviewField;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Report and review 2025 Form 1095-A facts</CardTitle>
        <CardDescription>
          Enter privacy-minimized Part I policy facts, all primary and continuation-page Part II covered-person lines, and Part III monthly values. These taxpayer-reported facts can be compared with a private source document, but do not establish tax-family membership, SLCSP eligibility, or tax treatment.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          This workspace is source-locked to tax year 2025. A saved claim or a “matches source” response never becomes a verified fact and cannot authorize Form 8962 or a Form 1040 amount.
        </p>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
        {reviewBlockers.map((blocker) => <p key={blocker} className="text-sm text-amber-800">{blocker}</p>)}

        <section aria-label="Report Form 1095-A facts" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold">Reported Form 1095-A statements</h3>
              <p className="text-sm text-muted-foreground">Use one entry per statement. Additional covered-person sheets are attached to that statement and carry no duplicate Part III amounts. Blank amount inputs stay blank; enter 0 only when the form shows zero.</p>
            </div>
            <div className="flex gap-2">
              {supersedesId && <Button type="button" variant="outline" onClick={startNewClaim}>Cancel revision</Button>}
              <Button type="button" variant="outline" onClick={addOriginal} disabled={statements.length >= 25}>Add another original form</Button>
              <Button type="button" variant="outline" onClick={startNewClaim}>Start a new claim</Button>
            </div>
          </div>

          <form onSubmit={(event) => void submitClaim(event)} className="space-y-4">
            {statements.map((statement) => {
              const hasSuccessor = statements.some((candidate) => candidate.supersedesDraftId === statement.draftId);
              return (
                <fieldset key={statement.draftId} className="space-y-4 rounded-lg border p-4">
                  <legend className="px-2 font-medium capitalize">{statement.formStatus} Form 1095-A</legend>
                  <p className="text-xs text-muted-foreground">
                    {statement.formStatus === 'original'
                      ? 'Original statement in this claim report.'
                      : `${statement.formStatus} statement; it replaces statement ${statement.supersedesDraftId ?? 'not selected'}.`}
                  </p>
                  <section aria-label={`Part I for statement ${statement.draftId}`} className="space-y-3 rounded-md border p-3">
                    <div>
                      <h4 className="font-medium">Part I — recipient and policy</h4>
                      <p className="text-xs text-muted-foreground">Names, SSNs, birth dates, full policy number, and address are not retained in this claim. Enter the policy number only to calculate its SHA-256 fingerprint in this browser; only the fingerprint is submitted.</p>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="grid gap-2 rounded-md border p-3">
                        <label className="grid gap-1 text-sm"><span>Marketplace identifier status</span>
                          <select className="h-9 rounded-md border bg-background px-2" value={statement.partI.marketplaceIdentifier.status}
                            onChange={(event) => updatePartI(statement.draftId, (partI) => ({ ...partI, marketplaceIdentifier: { status: event.target.value as PartIDraft['marketplaceIdentifier']['status'], value: event.target.value === 'reported' ? partI.marketplaceIdentifier.value : '' } }))}>
                            <option value="not_reviewed">Not checked</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
                          </select>
                        </label>
                        {statement.partI.marketplaceIdentifier.status === 'reported' && <label className="grid gap-1 text-sm"><span>Marketplace identifier</span>
                          <input className="h-9 rounded-md border bg-background px-2" maxLength={100} value={statement.partI.marketplaceIdentifier.value}
                            onChange={(event) => updatePartI(statement.draftId, (partI) => ({ ...partI, marketplaceIdentifier: { ...partI.marketplaceIdentifier, value: event.target.value } }))} />
                        </label>}
                        <label className="grid gap-1 text-sm"><span>Marketplace policy number status</span>
                          <select className="h-9 rounded-md border bg-background px-2" value={statement.partI.policyNumber.status}
                            onChange={(event) => updatePartI(statement.draftId, (partI) => ({ ...partI, policyNumber: { ...partI.policyNumber, status: event.target.value as PartIDraft['policyNumber']['status'], value: '', sha256: event.target.value === 'reported' ? partI.policyNumber.sha256 : null } }))}>
                            <option value="not_reviewed">Not checked</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
                          </select>
                        </label>
                        {statement.partI.policyNumber.status === 'reported' && <label className="grid gap-1 text-sm"><span>Policy number (use the last 15 characters if the form number is longer)</span>
                          <input className="h-9 rounded-md border bg-background px-2" maxLength={15} autoComplete="off" value={statement.partI.policyNumber.value} placeholder={statement.partI.policyNumber.sha256 ? 'Previously recorded; enter only to replace' : ''}
                            onChange={(event) => updatePartI(statement.draftId, (partI) => ({ ...partI, policyNumber: { ...partI.policyNumber, value: event.target.value } }))} />
                          {statement.partI.policyNumber.sha256 && !statement.partI.policyNumber.value && <span className="text-xs text-muted-foreground">A privacy-preserving fingerprint is already saved.</span>}
                        </label>}
                      </div>
                      <div className="grid gap-2 rounded-md border p-3">
                        <label className="grid gap-1 text-sm"><span>Issuer name status</span>
                          <select className="h-9 rounded-md border bg-background px-2" value={statement.partI.issuerName.status}
                            onChange={(event) => updatePartI(statement.draftId, (partI) => ({ ...partI, issuerName: { status: event.target.value as PartIDraft['issuerName']['status'], value: event.target.value === 'reported' ? partI.issuerName.value : '' } }))}>
                            <option value="not_reviewed">Not checked</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
                          </select>
                        </label>
                        {statement.partI.issuerName.status === 'reported' && <label className="grid gap-1 text-sm"><span>Issuer name</span>
                          <input className="h-9 rounded-md border bg-background px-2" maxLength={160} value={statement.partI.issuerName.value}
                            onChange={(event) => updatePartI(statement.draftId, (partI) => ({ ...partI, issuerName: { ...partI.issuerName, value: event.target.value } }))} />
                        </label>}
                        <div className="grid gap-2 rounded-md border p-3">
                          <label className="grid gap-1 text-sm"><span>Line 4 recipient name status</span>
                            <select className="h-9 rounded-md border bg-background px-2" value={statement.partI.recipient.nameStatus}
                              onChange={(event) => updatePartI(statement.draftId, (partI) => {
                                const nameStatus = event.target.value as PartIDraft['recipient']['nameStatus'];
                                const hasIdentity = nameStatus === 'reported' || partI.recipient.ssnStatus === 'reported' || partI.recipient.dateOfBirthStatus === 'reported';
                                return { ...partI, recipient: { ...partI.recipient, nameStatus, personReference: hasIdentity ? partI.recipient.personReference : '' } };
                              })}>
                              <option value="not_reviewed">Not checked</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
                            </select>
                          </label>
                          <label className="grid gap-1 text-sm"><span>Line 5 recipient SSN status</span>
                            <select className="h-9 rounded-md border bg-background px-2" value={statement.partI.recipient.ssnStatus}
                              onChange={(event) => updatePartI(statement.draftId, (partI) => {
                                const ssnStatus = event.target.value as PartIDraft['recipient']['ssnStatus'];
                                const hasIdentity = partI.recipient.nameStatus === 'reported' || ssnStatus === 'reported' || partI.recipient.dateOfBirthStatus === 'reported';
                                return { ...partI, recipient: { ...partI.recipient, ssnStatus, dateOfBirthStatus: ssnStatus === 'reported' && partI.recipient.dateOfBirthStatus === 'reported' ? 'blank' : partI.recipient.dateOfBirthStatus, personReference: hasIdentity ? partI.recipient.personReference : '' } };
                              })}>
                              <option value="not_reviewed">Not checked</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
                            </select>
                          </label>
                          <label className="grid gap-1 text-sm"><span>Line 6 recipient date-of-birth status</span>
                            <select className="h-9 rounded-md border bg-background px-2" value={statement.partI.recipient.dateOfBirthStatus}
                              onChange={(event) => updatePartI(statement.draftId, (partI) => {
                                const dateOfBirthStatus = event.target.value as PartIDraft['recipient']['dateOfBirthStatus'];
                                const hasIdentity = partI.recipient.nameStatus === 'reported' || partI.recipient.ssnStatus === 'reported' || dateOfBirthStatus === 'reported';
                                return { ...partI, recipient: { ...partI.recipient, dateOfBirthStatus, ssnStatus: dateOfBirthStatus === 'reported' && partI.recipient.ssnStatus === 'reported' ? 'blank' : partI.recipient.ssnStatus, personReference: hasIdentity ? partI.recipient.personReference : '' } };
                              })}>
                              <option value="not_reviewed">Not checked</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
                            </select>
                          </label>
                          {(statement.partI.recipient.nameStatus === 'reported' || statement.partI.recipient.ssnStatus === 'reported' || statement.partI.recipient.dateOfBirthStatus === 'reported') && (
                            <label className="grid gap-1 text-sm"><span>Recipient profile reference</span>
                              <select className="h-9 rounded-md border bg-background px-2" value={statement.partI.recipient.personReference}
                                onChange={(event) => updatePartI(statement.draftId, (partI) => ({ ...partI, recipient: { ...partI.recipient, personReference: event.target.value } }))}>
                                <option value="">Choose after comparing identity</option>{identityOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}<option value="unmapped">Unmapped person</option>
                              </select>
                            </label>
                          )}
                        </div>
                      </div>
                      <div className="grid gap-2 rounded-md border p-3">
                        <div className="grid gap-2 rounded-md border p-3">
                          <label className="grid gap-1 text-sm"><span>Line 7 spouse name status</span>
                            <select className="h-9 rounded-md border bg-background px-2" value={statement.partI.spouse.nameStatus}
                              onChange={(event) => updatePartI(statement.draftId, (partI) => {
                                const nameStatus = event.target.value as PartIDraft['spouse']['nameStatus'];
                                if (nameStatus === 'not_applicable') return { ...partI, spouse: { nameStatus, personReference: '', ssnStatus: 'not_applicable', dateOfBirthStatus: 'not_applicable' } };
                                const wasNotApplicable = partI.spouse.nameStatus === 'not_applicable';
                                const ssnStatus = wasNotApplicable ? (nameStatus === 'blank' ? 'blank' : 'not_reviewed') : partI.spouse.ssnStatus === 'not_applicable' ? 'not_reviewed' : partI.spouse.ssnStatus;
                                const dateOfBirthStatus = wasNotApplicable ? (nameStatus === 'blank' ? 'blank' : 'not_reviewed') : partI.spouse.dateOfBirthStatus === 'not_applicable' ? 'not_reviewed' : partI.spouse.dateOfBirthStatus;
                                const hasIdentity = nameStatus === 'reported' || ssnStatus === 'reported' || dateOfBirthStatus === 'reported';
                                return { ...partI, spouse: { ...partI.spouse, nameStatus, personReference: hasIdentity ? partI.spouse.personReference : '', ssnStatus, dateOfBirthStatus } };
                              })}>
                              <option value="not_reviewed">Not checked</option><option value="not_applicable">Not applicable</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
                            </select>
                          </label>
                          {statement.partI.spouse.nameStatus !== 'not_applicable' && <>
                            <label className="grid gap-1 text-sm"><span>Line 8 spouse SSN status</span>
                              <select className="h-9 rounded-md border bg-background px-2" value={statement.partI.spouse.ssnStatus}
                                onChange={(event) => updatePartI(statement.draftId, (partI) => {
                                  const ssnStatus = event.target.value as PartIDraft['spouse']['ssnStatus'];
                                  const dateOfBirthStatus = ssnStatus === 'reported' && partI.spouse.dateOfBirthStatus === 'reported' ? 'blank' : partI.spouse.dateOfBirthStatus;
                                  const hasIdentity = partI.spouse.nameStatus === 'reported' || ssnStatus === 'reported' || dateOfBirthStatus === 'reported';
                                  return { ...partI, spouse: { ...partI.spouse, ssnStatus, dateOfBirthStatus, personReference: hasIdentity ? partI.spouse.personReference : '' } };
                                })}>
                                <option value="not_reviewed">Not checked</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
                              </select>
                            </label>
                            <label className="grid gap-1 text-sm"><span>Line 9 spouse date-of-birth status</span>
                              <select className="h-9 rounded-md border bg-background px-2" value={statement.partI.spouse.dateOfBirthStatus}
                                onChange={(event) => updatePartI(statement.draftId, (partI) => {
                                  const dateOfBirthStatus = event.target.value as PartIDraft['spouse']['dateOfBirthStatus'];
                                  const ssnStatus = dateOfBirthStatus === 'reported' && partI.spouse.ssnStatus === 'reported' ? 'blank' : partI.spouse.ssnStatus;
                                  const hasIdentity = partI.spouse.nameStatus === 'reported' || ssnStatus === 'reported' || dateOfBirthStatus === 'reported';
                                  return { ...partI, spouse: { ...partI.spouse, dateOfBirthStatus, ssnStatus, personReference: hasIdentity ? partI.spouse.personReference : '' } };
                                })}>
                                <option value="not_reviewed">Not checked</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
                              </select>
                            </label>
                            {(statement.partI.spouse.nameStatus === 'reported' || statement.partI.spouse.ssnStatus === 'reported' || statement.partI.spouse.dateOfBirthStatus === 'reported') && (
                              <label className="grid gap-1 text-sm"><span>Spouse profile reference</span>
                                <select className="h-9 rounded-md border bg-background px-2" value={statement.partI.spouse.personReference}
                                  onChange={(event) => updatePartI(statement.draftId, (partI) => ({ ...partI, spouse: { ...partI.spouse, personReference: event.target.value } }))}>
                                  <option value="">Choose after comparing identity</option>{identityOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}<option value="unmapped">Unmapped person</option>
                                </select>
                              </label>
                            )}
                          </>}
                        </div>
                      </div>
                      <div className="grid gap-2 rounded-md border p-3">
                        {(['policyStartDate', 'policyTerminationDate'] as const).map((field) => (
                          <div key={field} className="grid gap-2 sm:grid-cols-2">
                            <label className="grid gap-1 text-sm"><span>{field === 'policyStartDate' ? 'Policy start date status' : 'Policy termination date status'}</span>
                              <select className="h-9 rounded-md border bg-background px-2" value={statement.partI[field].status}
                                onChange={(event) => updatePartI(statement.draftId, (partI) => ({ ...partI, [field]: { ...partI[field], status: event.target.value as PartIDraft[typeof field]['status'], value: event.target.value === 'reported' ? partI[field].value : '' } }))}>
                                <option value="not_reviewed">Not checked</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
                              </select>
                            </label>
                            {statement.partI[field].status === 'reported' && <label className="grid gap-1 text-sm"><span>{field === 'policyStartDate' ? 'Policy start date' : 'Policy termination date'}</span>
                              <input className="h-9 rounded-md border bg-background px-2" type="date" value={statement.partI[field].value}
                                onChange={(event) => updatePartI(statement.draftId, (partI) => ({ ...partI, [field]: { ...partI[field], value: event.target.value } }))} />
                            </label>}
                          </div>
                        ))}
                        <div className="grid gap-2 sm:grid-cols-2">
                          {([
                            ['streetStatus', 'Line 12 street address'],
                            ['cityStatus', 'Line 13 city or town'],
                            ['stateOrProvinceStatus', 'Line 14 state or province'],
                            ['countryAndPostalCodeStatus', 'Line 15 country and ZIP/postal code'],
                          ] as const).map(([field, label]) => (
                            <label key={field} className="grid gap-1 text-sm"><span>{label} status</span>
                              <select className="h-9 rounded-md border bg-background px-2" value={statement.partI.recipientAddress[field]}
                                onChange={(event) => updatePartI(statement.draftId, (partI) => ({ ...partI, recipientAddress: { ...partI.recipientAddress, [field]: event.target.value as PartIDraft['recipientAddress'][typeof field] } }))}>
                                <option value="not_reviewed">Not checked</option><option value="blank">Blank on form</option><option value="reported">Reported</option>
                              </select>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  </section>

                  <section aria-label={`Part II covered individuals for statement ${statement.draftId}`} className="space-y-3 rounded-md border p-3">
                    <div>
                      <h4 className="font-medium">Part II — covered individuals</h4>
                      <p className="text-xs text-muted-foreground">
                        Record each primary page and additional Part II page separately. A continuation page belongs to this same statement, carries only lines 16–20, and must not repeat its Part III monthly amounts.
                      </p>
                    </div>
                    <label className="grid max-w-sm gap-1 text-sm"><span>Additional Part II pages</span>
                      <select className="h-9 rounded-md border bg-background px-2" value={statement.partIIContinuationStatus}
                        onChange={(event) => changeContinuationStatus(statement.draftId, event.target.value as StatementDraft['partIIContinuationStatus'])}>
                        <option value="not_reviewed">Not checked</option><option value="none">No continuation pages</option><option value="present">Continuation pages present</option>
                      </select>
                    </label>
                    <div><h5 className="text-sm font-medium">Primary Part II page</h5>{renderCoveredPersonPage(statement.draftId, statement.coveredIndividuals, 1)}</div>
                    {statement.continuationSheets.map((sheet) => (
                      <div key={sheet.sheetNumber} className="space-y-2 rounded-md border p-3">
                        <div className="flex items-center justify-between gap-2"><h5 className="text-sm font-medium">Additional Part II page {sheet.sheetNumber}</h5>
                          <Button type="button" variant="ghost" onClick={() => removeContinuationSheet(statement.draftId, sheet.sheetNumber)}>Remove page</Button></div>
                        {renderCoveredPersonPage(statement.draftId, sheet.coveredIndividuals, sheet.sheetNumber)}
                      </div>
                    ))}
                    {statement.partIIContinuationStatus === 'present' && statement.continuationSheets.length < 24 && (
                      <Button type="button" variant="outline" onClick={() => addContinuationSheet(statement.draftId)}>Add Part II continuation page</Button>
                    )}
                  </section>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[680px] border-collapse text-sm">
                      <thead>
                        <tr className="border-b text-left">
                          <th className="p-2">Month</th>
                          {AMOUNT_FIELDS.map((field) => <th key={field.key} className="p-2">{field.label}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {statement.monthlyAmounts.map((row) => (
                          <tr key={row.month} className="border-b last:border-0">
                            <th scope="row" className="p-2 text-left font-medium">{new Date(2025, row.month - 1, 1).toLocaleString('en-US', { month: 'long' })}</th>
                            {AMOUNT_FIELDS.map((field) => (
                              <td key={field.key} className="p-2">
                                <input
                                  className="h-9 w-36 rounded-md border bg-background px-2"
                                  type="number"
                                  min="0"
                                  step="1"
                                  inputMode="numeric"
                                  aria-label={`${new Date(2025, row.month - 1, 1).toLocaleString('en-US', { month: 'long' })} ${field.label}`}
                                  value={row[field.key]}
                                  onChange={(event) => updateMonthlyAmount(statement.draftId, row.month, field.key, event.target.value)}
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="grid gap-3 md:grid-cols-3">
                    {AMOUNT_FIELDS.map((field) => (
                      <label key={field.key} className="grid gap-1 text-sm">
                        <span>Annual total — {field.label}</span>
                        <input
                          className="h-10 rounded-md border bg-background px-3"
                          type="number"
                          min="0"
                          step="1"
                          inputMode="numeric"
                          value={statement.annualTotals[field.key]}
                          onChange={(event) => updateStatement(statement.draftId, (current) => ({
                            ...current,
                            annualTotals: { ...current.annualTotals, [field.key]: event.target.value },
                          }))}
                        />
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">When all 12 monthly values and an annual total are provided for a column, they must agree exactly. Do not estimate a missing line.</p>
                  {!hasSuccessor && statement.formStatus !== 'void' && statements.length < 25 && (
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="ghost" onClick={() => addCorrection(statement, 'corrected')}>Add corrected statement</Button>
                      <Button type="button" variant="ghost" onClick={() => addCorrection(statement, 'void')}>Add void statement</Button>
                    </div>
                  )}
                </fieldset>
              );
            })}
            <Button type="submit" disabled={savingClaim || loading}>
              {savingClaim ? 'Saving reported facts…' : supersedesId ? 'Save new claim revision' : 'Save reported claim for review'}
            </Button>
          </form>
        </section>

        <section aria-label="Saved Form 1095-A claims" className="space-y-3 border-t pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-semibold">Saved claim history</h3>
              <p className="text-sm text-muted-foreground">Revisions are append-only. Only current revisions can receive new source comparisons.</p>
            </div>
            <Button type="button" variant="outline" onClick={() => { setLoading(true); setError(null); void loadWorkspace(); }} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</Button>
          </div>
          {currentClaims.length === 0 ? (
            <p className="text-sm text-muted-foreground">No structured 2025 Form 1095-A claim has been saved for this tax profile yet.</p>
          ) : (
            <div className="grid gap-2">
              {claims.map((claim) => (
                <div key={claim.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-3 py-2">
                  <div>
                    <p className="text-sm font-medium">{claim.isCurrentRevision ? 'Current claim' : 'Earlier revision'} · {claim.statements.length} statement(s)</p>
                    <p className="text-xs text-muted-foreground">Saved {new Date(claim.createdAt).toLocaleString()} · reported, not verified</p>
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" variant={selectedClaimId === claim.id ? 'default' : 'outline'} onClick={() => setSelectedClaimId(claim.id)}>Review source</Button>
                    {claim.isCurrentRevision && <Button type="button" variant="outline" onClick={() => reviseClaim(claim)}>Create revision</Button>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section aria-label="Compare Form 1095-A with a source document" className="space-y-4 border-t pt-5">
          <div>
            <h3 className="font-semibold">Compare a reported line with an uploaded document</h3>
            <p className="text-sm text-muted-foreground">Open the private source, compare the selected reported field yourself, and save the comparison outcome. Stored source bytes and an owner comparison do not confirm eligibility or tax treatment.</p>
          </div>
          {documents.length === 0 && !loading ? (
            <p className="text-sm text-muted-foreground">Upload the Form 1095-A document first from <Link className="underline" href="/documents">Documents</Link>.</p>
          ) : null}
          <form onSubmit={(event) => void submitReview(event)} className="grid gap-3 md:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span>Current claim revision</span>
              <select className="h-10 rounded-md border bg-background px-3" value={selectedClaimId} onChange={(event) => { setSelectedClaimId(event.target.value); setSelectedStatementKey(''); }} disabled={currentClaims.length === 0}>
                <option value="">Choose a current claim…</option>
                {currentClaims.map((claim) => <option key={claim.id} value={claim.id}>{new Date(claim.createdAt).toLocaleString()} · {claim.statements.length} statement(s)</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span>Form 1095-A statement</span>
              <select className="h-10 rounded-md border bg-background px-3" value={selectedStatement?.statementRecordKey ?? ''} onChange={(event) => setSelectedStatementKey(event.target.value)} disabled={!selectedClaim}>
                {selectedClaim?.statements.map((statement, index) => <option key={statement.statementRecordKey} value={statement.statementRecordKey}>{index + 1}. {statement.formStatus}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span>Reported field</span>
              <select className="h-10 rounded-md border bg-background px-3" value={activeReviewField} onChange={(event) => setSourceField(event.target.value as SourceField)}>
                {reviewFields.map((field) => <option key={field.value} value={field.value}>{field.label}</option>)}
              </select>
            </label>
            {isMonthlyField(activeReviewField) && (
              <label className="grid gap-1 text-sm">
                <span>Month</span>
                <select className="h-10 rounded-md border bg-background px-3" value={month} onChange={(event) => setMonth(Number(event.target.value))}>
                  {Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{new Date(2025, index, 1).toLocaleString('en-US', { month: 'long' })}</option>)}
                </select>
              </label>
            )}
            <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm md:col-span-2">
              <span className="font-medium">Reported value — {selectedReviewFieldLabel}: </span>
              <span>{reportValue(selectedStatement, activeReviewField, isMonthlyField(activeReviewField) ? month : null)}</span>
            </div>
            <label className="grid gap-1 text-sm">
              <span>Private uploaded document</span>
              <select className="h-10 rounded-md border bg-background px-3" value={documentId} onChange={(event) => setDocumentId(event.target.value)} disabled={documents.length === 0}>
                <option value="">Choose a document…</option>
                {documents.map((document) => <option key={document.id} value={document.id}>{document.file_name}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span>Page or location (optional)</span>
              <input className="h-10 rounded-md border bg-background px-3" maxLength={160} value={pageLocator} onChange={(event) => setPageLocator(event.target.value)} placeholder="For example: Form 1095-A, Part III" />
            </label>
            <div className="flex flex-wrap items-end gap-2 md:col-span-2">
              <Button type="button" variant="outline" onClick={openSourceDocument} disabled={!selectedDocument}>Open private document</Button>
              {OUTCOMES.map((option) => (
                <label key={option.value} className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="radio" name="phase6-review-outcome" value={option.value} checked={outcome === option.value} onChange={() => setOutcome(option.value)} />
                  {option.label}
                </label>
              ))}
              <Button type="submit" disabled={!selectedClaim?.isCurrentRevision || !selectedStatement || !selectedDocument || !outcome || savingReview || loading}>
                {savingReview ? 'Saving comparison…' : 'Save comparison'}
              </Button>
            </div>
          </form>
          {visibleReviews.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-sm font-medium">Comparison history for the selected claim</h4>
              {visibleReviews.map((review) => (
                <p key={review.id} className="rounded-md border px-3 py-2 text-xs text-muted-foreground">
                  {reviewFields.find((field) => field.value === review.sourceField)?.label ?? review.sourceField}
                  {review.month === null ? '' : ` · month ${review.month}`} · {outcomeText(review.outcome)} · {review.reviewStatus} · {new Date(review.createdAt).toLocaleString()}
                </p>
              ))}
            </div>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
