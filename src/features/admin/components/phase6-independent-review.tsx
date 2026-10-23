'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Phase6CoveredPersonReference } from '@/engines/tax/accuracy/phase6-form-1095a-reported-facts';
import {
  phase6PartIIReviewField,
  phase6PartIIReviewFieldParts,
  phase6ReportSourceFieldValue,
  type Phase6IndependentReviewSourceField,
} from '@/engines/tax/accuracy/phase6-independent-review-contract';
import type { CurrentV3ReportedStatement, CurrentV4ReportedStatement, ReportedStatement } from '@/features/dashboard/services/phase6-ptc-intake-adapter';

type SourceField = Phase6IndependentReviewSourceField;

type ReportedValue = number | string | null | Phase6CoveredPersonReference;

interface IdentityOption {
  readonly personReference: Phase6CoveredPersonReference;
  readonly label: string;
}

type Statement = ReportedStatement;

function isV3Statement(statement: Statement): statement is CurrentV3ReportedStatement {
  return 'partI' in statement;
}

function isV4Statement(statement: Statement): statement is CurrentV4ReportedStatement {
  return 'partI' in statement && 'recipientAddress' in statement.partI;
}

interface ReviewClaim {
  readonly id: string;
  readonly createdAt: string;
  readonly statements: readonly Statement[];
  readonly identityOptions: readonly IdentityOption[];
  readonly sourceArtifacts: ReadonlyArray<{ readonly id: string }>;
  readonly reviews: ReadonlyArray<{
    readonly id: string;
    readonly sourceArtifactId: string;
    readonly statementRecordKey: string;
    readonly sourceField: SourceField;
    readonly month: number | null;
    readonly outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
    readonly sourcePage: number | null;
    readonly createdAt: string;
  }>;
}

interface QueueResponse {
  readonly claims: readonly ReviewClaim[];
  readonly nextCursor: string | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

interface DocumentResponse {
  readonly signedUrl: string;
  readonly expiresInSeconds: number;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

const standardSourceFields: ReadonlyArray<{ readonly value: SourceField; readonly label: string }> = [
  { value: 'form_status', label: 'Form status: original, corrected, or void' },
  { value: 'monthly_column_a', label: 'Monthly column A: enrollment premiums' },
  { value: 'monthly_column_b', label: 'Monthly column B: SLCSP premiums' },
  { value: 'monthly_column_c', label: 'Monthly column C: advance PTC' },
  { value: 'annual_column_a', label: 'Annual column A: enrollment premiums' },
  { value: 'annual_column_b', label: 'Annual column B: SLCSP premiums' },
  { value: 'annual_column_c', label: 'Annual column C: advance PTC' },
];
const partISourceFields: ReadonlyArray<{ readonly value: SourceField; readonly label: string }> = [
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
const partIV4SourceFields: ReadonlyArray<{ readonly value: SourceField; readonly label: string }> = [
  { value: 'part_i_marketplace_identifier_status', label: 'Part I line 1: Marketplace identifier status' },
  { value: 'part_i_marketplace_identifier_value', label: 'Part I line 1: Marketplace identifier' },
  { value: 'part_i_policy_number_status', label: 'Part I line 2: policy number status' },
  { value: 'part_i_policy_number_sha256', label: 'Part I line 2: policy number (fingerprint only)' },
  { value: 'part_i_issuer_name_status', label: 'Part I line 3: issuer name status' },
  { value: 'part_i_issuer_name_value', label: 'Part I line 3: issuer name' },
  { value: 'part_i_recipient_name_status', label: 'Part I line 4: recipient name status' },
  { value: 'part_i_recipient_person_reference', label: 'Part I lines 4–6: recipient profile link' },
  { value: 'part_i_recipient_ssn_status', label: 'Part I line 5: recipient SSN status' },
  { value: 'part_i_recipient_date_of_birth_status', label: 'Part I line 6: recipient date of birth status' },
  { value: 'part_i_spouse_name_status', label: 'Part I line 7: spouse name status' },
  { value: 'part_i_spouse_person_reference', label: 'Part I lines 7–9: spouse profile link' },
  { value: 'part_i_spouse_ssn_status', label: 'Part I line 8: spouse SSN status' },
  { value: 'part_i_spouse_date_of_birth_status', label: 'Part I line 9: spouse date of birth status' },
  { value: 'part_i_policy_start_date_status', label: 'Part I line 10: policy start date status' },
  { value: 'part_i_policy_start_date_value', label: 'Part I line 10: policy start date' },
  { value: 'part_i_policy_termination_date_status', label: 'Part I line 11: policy termination date status' },
  { value: 'part_i_policy_termination_date_value', label: 'Part I line 11: policy termination date' },
  { value: 'part_i_street_address_status', label: 'Part I line 12: street address status' },
  { value: 'part_i_city_status', label: 'Part I line 13: city status' },
  { value: 'part_i_state_or_province_status', label: 'Part I line 14: state or province status' },
  { value: 'part_i_country_and_postal_code_status', label: 'Part I line 15: country and postal code status' },
  { value: 'part_ii_continuation_status', label: 'Part II continuation-page status' },
];

const monthNames = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function reportedValue(statement: Statement | undefined, field: SourceField, month: number): ReportedValue | undefined {
  if (!statement) return undefined;
  return phase6ReportSourceFieldValue(statement, field, field.startsWith('monthly_') ? month : null);
}

function sourceFieldsForStatement(statement: Statement | undefined): ReadonlyArray<{ readonly value: SourceField; readonly label: string }> {
  if (!statement) return standardSourceFields;
  const fields = [...standardSourceFields];
  if (isV4Statement(statement)) fields.push(...partIV4SourceFields);
  else if (isV3Statement(statement)) fields.push(...partISourceFields);
  if ('coveredIndividuals' in statement) {
    const fieldsForLine = (line: 16 | 17 | 18 | 19 | 20, sheetNumber?: number) => [
      { value: phase6PartIIReviewField(line, 'line_status'), label: `Part II primary page line ${line}: person or blank` },
      { value: phase6PartIIReviewField(line, 'person_reference'), label: `Part II primary page line ${line}: identity link` },
      ...(isV4Statement(statement) ? [
        { value: phase6PartIIReviewField(line, 'ssn_status', sheetNumber), label: `Part II ${sheetNumber ? `page ${sheetNumber}` : 'primary page'} line ${line}: SSN status` },
        { value: phase6PartIIReviewField(line, 'date_of_birth_status', sheetNumber), label: `Part II ${sheetNumber ? `page ${sheetNumber}` : 'primary page'} line ${line}: date of birth status` },
      ] : []),
      { value: phase6PartIIReviewField(line, 'coverage_start_date', sheetNumber), label: `Part II ${sheetNumber ? `page ${sheetNumber}` : 'primary page'} line ${line}: coverage start date` },
      { value: phase6PartIIReviewField(line, 'coverage_termination_date', sheetNumber), label: `Part II ${sheetNumber ? `page ${sheetNumber}` : 'primary page'} line ${line}: coverage termination date` },
    ];
    fields.push(...([16, 17, 18, 19, 20] as const).flatMap((line) => fieldsForLine(line)));
  }
  if (isV3Statement(statement)) {
    for (const sheet of statement.continuationSheets) {
      fields.push(...([16, 17, 18, 19, 20] as const).flatMap((line) => [
        { value: phase6PartIIReviewField(line, 'line_status', sheet.sheetNumber), label: `Part II page ${sheet.sheetNumber} line ${line}: person or blank` },
        { value: phase6PartIIReviewField(line, 'person_reference', sheet.sheetNumber), label: `Part II page ${sheet.sheetNumber} line ${line}: identity link` },
        ...(isV4Statement(statement) ? [
          { value: phase6PartIIReviewField(line, 'ssn_status', sheet.sheetNumber), label: `Part II page ${sheet.sheetNumber} line ${line}: SSN status` },
          { value: phase6PartIIReviewField(line, 'date_of_birth_status', sheet.sheetNumber), label: `Part II page ${sheet.sheetNumber} line ${line}: date of birth status` },
        ] : []),
        { value: phase6PartIIReviewField(line, 'coverage_start_date', sheet.sheetNumber), label: `Part II page ${sheet.sheetNumber} line ${line}: coverage start date` },
        { value: phase6PartIIReviewField(line, 'coverage_termination_date', sheet.sheetNumber), label: `Part II page ${sheet.sheetNumber} line ${line}: coverage termination date` },
      ]));
    }
  }
  return fields;
}

function referenceToken(value: Phase6CoveredPersonReference): string {
  return value.kind === 'household_member' ? `member:${value.householdMemberId}` : value.kind;
}

function referenceFromToken(value: string): Phase6CoveredPersonReference | null {
  if (value === 'taxpayer') return { kind: 'taxpayer' };
  if (value === 'unmapped') return { kind: 'unmapped' };
  const match = /^member:([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(value);
  return match ? { kind: 'household_member', householdMemberId: match[1] } : null;
}

function formatReportedValue(value: ReportedValue | undefined, options: readonly IdentityOption[]): string {
  if (value === undefined) return 'Unavailable';
  if (value === null) return 'Blank on claim';
  if (typeof value === 'number') return `$${value.toLocaleString('en-US')}`;
  if (typeof value === 'object') {
    return options.find((option) => referenceToken(option.personReference) === referenceToken(value))?.label
      ?? (value.kind === 'unmapped' ? 'Unmapped person' : 'Profile person unavailable');
  }
  return value;
}

function isMonthlyField(field: SourceField) {
  return field.startsWith('monthly_');
}

function errorMessage(body: unknown): string {
  if (body !== null && typeof body === 'object') {
    const record = body as Record<string, unknown>;
    if (typeof record.error === 'string') return record.error;
    if (record.error !== null && typeof record.error === 'object') {
      const nestedMessage = (record.error as Record<string, unknown>).message;
      if (typeof nestedMessage === 'string') return nestedMessage;
    }
  }
  return 'The source review could not be completed.';
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

export function Phase6IndependentReview() {
  const [claims, setClaims] = useState<ReviewClaim[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedClaimId, setSelectedClaimId] = useState('');
  const [selectedStatementKey, setSelectedStatementKey] = useState('');
  const [selectedArtifactId, setSelectedArtifactId] = useState('');
  const [sourceField, setSourceField] = useState<SourceField>('monthly_column_a');
  const [month, setMonth] = useState(1);
  const [observedValue, setObservedValue] = useState('');
  const [sourcePage, setSourcePage] = useState('');
  const [unableToReconcile, setUnableToReconcile] = useState(false);
  const [sourceValueBlank, setSourceValueBlank] = useState(false);
  const [signedUrl, setSignedUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedClaim = claims.find((claim) => claim.id === selectedClaimId);
  const selectedStatement = selectedClaim?.statements.find((statement) => statement.statementRecordKey === selectedStatementKey);
  const currentArtifact = selectedClaim?.sourceArtifacts.find((artifact) => artifact.id === selectedArtifactId);
  const availableSourceFields = sourceFieldsForStatement(selectedStatement);
  const activeSourceField = availableSourceFields.some((field) => field.value === sourceField)
    ? sourceField
    : availableSourceFields[0]?.value ?? 'form_status';
  const selectedPartIIField = phase6PartIIReviewFieldParts(activeSourceField);
  const currentReportedValue = reportedValue(selectedStatement, activeSourceField, month);
  const isPartIPersonReference = activeSourceField === 'part_i_recipient_person_reference'
    || activeSourceField === 'part_i_spouse_person_reference';
  const isIdentityColumn = activeSourceField === 'part_i_recipient_identity_column'
    || activeSourceField === 'part_i_spouse_identity_column';
  const isPartIStatus = activeSourceField.startsWith('part_i_') && activeSourceField.endsWith('_status')
    || activeSourceField === 'part_ii_continuation_status';
  const isPartIIIdentityStatus = selectedPartIIField?.field === 'ssn_status'
    || selectedPartIIField?.field === 'date_of_birth_status';
  const isPartITextValue = activeSourceField === 'part_i_marketplace_identifier_value'
    || activeSourceField === 'part_i_issuer_name_value';
  const isPartIDateValue = activeSourceField === 'part_i_policy_start_date_value'
    || activeSourceField === 'part_i_policy_termination_date_value';
  const isPolicyNumberValue = activeSourceField === 'part_i_policy_number_sha256';
  const formattedReportedValue = isPolicyNumberValue && currentReportedValue !== null && currentReportedValue !== undefined
    ? 'Policy number fingerprint recorded; source value hidden'
    : formatReportedValue(currentReportedValue, selectedClaim?.identityOptions ?? []);

  function clearObservation() {
    setObservedValue('');
    setSourceValueBlank(false);
    setUnableToReconcile(false);
    setSourcePage('');
    setSignedUrl('');
    setNotice('');
  }

  const loadQueue = useCallback(async (afterId?: string, append = false) => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ taxYear: '2025' });
      if (afterId) query.set('afterId', afterId);
      const response = await fetch(`/api/ms-admin/tax-reviews/phase6-ptc?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as QueueResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || !Array.isArray(result.claims)) {
        throw new Error('The review queue returned an unexpected evidence status.');
      }
      setClaims((previous) => append ? [...previous, ...result.claims] : [...result.claims]);
      setNextCursor(result.nextCursor);
      if (result.claims.length > 0 && (!append || claims.length === 0)) {
        const firstClaim = result.claims[0];
        setSelectedClaimId(firstClaim.id);
        setSelectedStatementKey(firstClaim.statements[0]?.statementRecordKey ?? '');
        setSelectedArtifactId(firstClaim.sourceArtifacts[0]?.id ?? '');
      }
      if (!append && result.claims.length === 0) {
        setSelectedClaimId('');
        setSelectedStatementKey('');
        setSelectedArtifactId('');
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'The review queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [claims.length]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadQueue(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadQueue]);

  async function openSelectedSource() {
    if (!selectedClaim || !currentArtifact) return;
    setError('');
    setNotice('');
    setSignedUrl('');
    try {
      const query = new URLSearchParams({
        taxYear: '2025',
        claimId: selectedClaim.id,
        sourceArtifactId: currentArtifact.id,
      });
      const response = await fetch(`/api/ms-admin/tax-reviews/phase6-ptc?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as DocumentResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || typeof result.signedUrl !== 'string') {
        throw new Error('The document response did not retain the review-only status.');
      }
      setSignedUrl(result.signedUrl);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'The private document could not be opened.');
    }
  }

  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedClaim || !selectedStatement || !currentArtifact) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const numericValue = Number(observedValue);
      let observedSourceValue: ReportedValue = null;
      if (!unableToReconcile && !sourceValueBlank) {
        if (activeSourceField === 'form_status' || selectedPartIIField?.field === 'line_status' || isPartIIIdentityStatus || isPartIStatus || isIdentityColumn) {
          if (!observedValue) throw new Error('Choose the exact status shown on the source line.');
          observedSourceValue = observedValue;
        } else if (selectedPartIIField?.field === 'person_reference' || isPartIPersonReference) {
          const selectedReference = referenceFromToken(observedValue);
          if (!selectedReference) throw new Error('Select the profile person shown on the source identity field.');
          observedSourceValue = selectedReference;
        } else if (selectedPartIIField?.field === 'coverage_start_date' || selectedPartIIField?.field === 'coverage_termination_date' || isPartIDateValue) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(observedValue) || Number.isNaN(Date.parse(`${observedValue}T00:00:00.000Z`))) {
            throw new Error('Enter the exact date shown on the source line, or mark it blank.');
          }
          observedSourceValue = observedValue;
        } else if (isPolicyNumberValue || isPartITextValue) {
          if (observedValue.trim() === '' || (isPolicyNumberValue && observedValue.trim().length > 15)) {
            throw new Error(isPolicyNumberValue ? 'Enter the exact Marketplace policy number, up to 15 characters, or mark it blank.' : 'Enter the exact text shown on the source, or mark it blank.');
          }
          observedSourceValue = observedValue;
        } else {
          if (observedValue.trim() === '' || !Number.isSafeInteger(numericValue) || numericValue < 0) {
            throw new Error('Enter the exact whole-dollar amount you read from the document, or mark it blank.');
          }
          observedSourceValue = numericValue;
        }
      }
      const response = await fetch('/api/ms-admin/tax-reviews/phase6-ptc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear: 2025,
          claimId: selectedClaim.id,
          sourceArtifactId: currentArtifact.id,
          statementRecordKey: selectedStatement.statementRecordKey,
          sourceField: activeSourceField,
          month: isMonthlyField(activeSourceField) ? month : null,
          observedValue: unableToReconcile || sourceValueBlank ? null : observedSourceValue,
          unableToReconcile,
          sourcePage: sourcePage.trim() ? Number(sourcePage) : null,
        }),
      });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as { saved?: boolean; calculationPermitted?: boolean; verifiedFactCount?: number; review?: { outcome?: string } };
      if (result.saved !== true || result.calculationPermitted !== false || result.verifiedFactCount !== 0) {
        throw new Error('The saved result did not retain the review-only status.');
      }
      setNotice(`Saved independent comparison: ${(result.review?.outcome ?? 'review recorded').replaceAll('_', ' ')}. No fact was promoted into calculation.`);
      setObservedValue('');
      setUnableToReconcile(false);
      setSourceValueBlank(false);
      await loadQueue(undefined, false);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The independent comparison could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
        This workflow records an independent human comparison of one reported field against the linked private document. For a Part II identity link, compare the source name, date of birth, and SSN last four to the displayed profile record. A covered person is not automatically a tax-family member. A match does not verify policy-family membership, coverage eligibility, SLCSP eligibility, credit calculation, or tax treatment. All data remains outside the calculation engine.
      </p>

      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">{notice}</p>}

      {loading && claims.length === 0 ? <p className="text-sm text-muted-foreground">Loading review queue…</p> : null}
      {!loading && claims.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {nextCursor
            ? 'This page has no reviewable claims. Load the next page to continue.'
            : 'No current 2025 Form 1095-A claims with a valid linked source document are available for review.'}
        </p>
      ) : null}
      {claims.length === 0 && nextCursor && (
        <Button type="button" variant="outline" onClick={() => void loadQueue(nextCursor, true)} disabled={loading}>
          {loading ? 'Loading…' : 'Load more claims'}
        </Button>
      )}

      {claims.length > 0 && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="grid min-w-64 flex-1 gap-1 text-sm">
              <span>PTC claim revision</span>
              <select className="h-10 rounded-md border bg-background px-3" value={selectedClaimId} onChange={(event) => {
                clearObservation();
                const claim = claims.find((item) => item.id === event.target.value);
                setSelectedClaimId(event.target.value);
                setSelectedStatementKey(claim?.statements[0]?.statementRecordKey ?? '');
                setSelectedArtifactId(claim?.sourceArtifacts[0]?.id ?? '');
                const firstStatement = claim?.statements[0];
                if ((!firstStatement || !('coveredIndividuals' in firstStatement)) && sourceField.startsWith('part_ii_')) setSourceField('monthly_column_a');
                setSignedUrl('');
              }}>
                {claims.map((claim) => <option key={claim.id} value={claim.id}>{claim.statements.length} statement(s) · {new Date(claim.createdAt).toLocaleDateString()}</option>)}
              </select>
            </label>
            {nextCursor && <Button type="button" variant="outline" onClick={() => void loadQueue(nextCursor, true)} disabled={loading}>Load more claims</Button>}
            <Button type="button" variant="outline" onClick={() => void loadQueue()} disabled={loading}>Refresh queue</Button>
          </div>

          {selectedClaim && (
            <form onSubmit={(event) => void submitReview(event)} className="grid gap-4 rounded-md border p-4">
              <div className="grid gap-3 md:grid-cols-2">
                <label className="grid gap-1 text-sm">
                  <span>Source document</span>
                  <select className="h-10 rounded-md border bg-background px-3" value={selectedArtifactId} onChange={(event) => { clearObservation(); setSelectedArtifactId(event.target.value); }}>
                    {selectedClaim.sourceArtifacts.map((artifact, index) => <option key={artifact.id} value={artifact.id}>Linked document {index + 1}</option>)}
                  </select>
                </label>
                <div className="flex items-end">
                  <Button type="button" variant="outline" onClick={() => void openSelectedSource()} disabled={!currentArtifact}>Open private source</Button>
                </div>
                <label className="grid gap-1 text-sm">
                  <span>Form 1095-A statement</span>
                  <select className="h-10 rounded-md border bg-background px-3" value={selectedStatementKey} onChange={(event) => {
                    clearObservation();
                    const statementKey = event.target.value;
                    const statement = selectedClaim.statements.find((item) => item.statementRecordKey === statementKey);
                    setSelectedStatementKey(statementKey);
                    if ((!statement || !('coveredIndividuals' in statement)) && sourceField.startsWith('part_ii_')) setSourceField('monthly_column_a');
                  }}>
                    {selectedClaim.statements.map((statement, index) => <option key={statement.statementRecordKey} value={statement.statementRecordKey}>{index + 1}. {statement.formStatus}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  <span>Source field</span>
                  <select className="h-10 rounded-md border bg-background px-3" value={activeSourceField} onChange={(event) => { clearObservation(); setSourceField(event.target.value as SourceField); }}>
                    {availableSourceFields.map((field) => <option key={field.value} value={field.value}>{field.label}</option>)}
                  </select>
                </label>
                {isMonthlyField(activeSourceField) && (
                  <label className="grid gap-1 text-sm">
                    <span>Month</span>
                    <select className="h-10 rounded-md border bg-background px-3" value={month} onChange={(event) => { clearObservation(); setMonth(Number(event.target.value)); }}>
                      {monthNames.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}
                    </select>
                  </label>
                )}
                <div className="rounded-md border bg-muted/20 p-3 text-sm">
                  <span className="font-medium">Taxpayer-reported value: </span>{formattedReportedValue}
                </div>
                <label className="grid gap-1 text-sm">
                  <span>Page number (optional)</span>
                  <input className="h-10 rounded-md border bg-background px-3" type="number" min="1" max="300" step="1" value={sourcePage} onChange={(event) => setSourcePage(event.target.value)} />
                </label>
                {activeSourceField === 'form_status' ? (
                  <label className="grid gap-1 text-sm">
                    <span>Status read from the document</span>
                    <select className="h-10 rounded-md border bg-background px-3" value={observedValue} onChange={(event) => setObservedValue(event.target.value)} disabled={unableToReconcile}>
                      <option value="">Choose status…</option>
                      <option value="original">Original</option>
                      <option value="corrected">Corrected</option>
                      <option value="void">Void</option>
                    </select>
                  </label>
                ) : selectedPartIIField?.field === 'line_status' ? (
                  <label className="grid gap-1 text-sm">
                    <span>Part II line status read from the document</span>
                    <select className="h-10 rounded-md border bg-background px-3" value={observedValue} onChange={(event) => { setObservedValue(event.target.value); setSourceValueBlank(false); }} disabled={unableToReconcile}>
                      <option value="">Choose status…</option>
                      <option value="blank">Blank line</option>
                      <option value="person_reported">Covered person listed</option>
                    </select>
                  </label>
                ) : selectedPartIIField?.field === 'person_reference' || isPartIPersonReference ? (
                  <div className="space-y-2">
                    <label className="grid gap-1 text-sm">
                      <span>Profile identity matching the source identity</span>
                      <select className="h-10 rounded-md border bg-background px-3" value={observedValue} onChange={(event) => { setObservedValue(event.target.value); setSourceValueBlank(false); }} disabled={unableToReconcile || sourceValueBlank}>
                        <option value="">Choose matched identity…</option>
                        {selectedClaim.identityOptions.map((option) => <option key={referenceToken(option.personReference)} value={referenceToken(option.personReference)}>{option.label}</option>)}
                        <option value="unmapped">Person cannot be linked to this profile</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={sourceValueBlank} onChange={(event) => { setSourceValueBlank(event.target.checked); if (event.target.checked) { setObservedValue(''); setUnableToReconcile(false); } }} />
                      {isPartIPersonReference ? 'No profile identity can be linked' : 'No covered individual is listed on this line'}
                    </label>
                  </div>
                ) : isIdentityColumn ? (
                  <label className="grid gap-1 text-sm">
                    <span>Identity column reported on Part I</span>
                    <select className="h-10 rounded-md border bg-background px-3" value={observedValue} onChange={(event) => setObservedValue(event.target.value)} disabled={unableToReconcile}>
                      <option value="">Choose identity column…</option>
                      <option value="ssn">SSN</option><option value="date_of_birth">Date of birth</option><option value="blank">Blank</option>
                    </select>
                  </label>
                ) : isPartIStatus || isPartIIIdentityStatus ? (
                  <label className="grid gap-1 text-sm">
                    <span>{isPartIIIdentityStatus ? 'Part II identity-column status read from the source' : 'Part I or continuation status read from the source'}</span>
                    <select className="h-10 rounded-md border bg-background px-3" value={observedValue} onChange={(event) => setObservedValue(event.target.value)} disabled={unableToReconcile}>
                      <option value="">Choose status…</option>
                      {activeSourceField === 'part_ii_continuation_status' ? <>
                        <option value="none">No continuation page</option><option value="present">Continuation page present</option>
                      </> : <>
                        <option value="blank">Blank</option><option value="reported">Reported</option>
                      </>}
                    </select>
                  </label>
                ) : selectedPartIIField?.field === 'coverage_start_date' || selectedPartIIField?.field === 'coverage_termination_date' || isPartIDateValue ? (
                  <div className="space-y-2">
                    <label className="grid gap-1 text-sm">
                      <span>{isPartIDateValue
                        ? activeSourceField === 'part_i_policy_start_date_value' ? 'Policy start date read from the document' : 'Policy termination date read from the document'
                        : selectedPartIIField?.field === 'coverage_start_date' ? 'Coverage start date read from the document' : 'Coverage termination date read from the document'}</span>
                      <input className="h-10 rounded-md border bg-background px-3" type="date" value={observedValue} onChange={(event) => { setObservedValue(event.target.value); setSourceValueBlank(false); }} disabled={unableToReconcile || sourceValueBlank} />
                    </label>
                    <label className="flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={sourceValueBlank} onChange={(event) => { setSourceValueBlank(event.target.checked); if (event.target.checked) { setObservedValue(''); setUnableToReconcile(false); } }} />
                      The source date field is blank
                    </label>
                  </div>
                ) : isPolicyNumberValue || isPartITextValue ? (
                  <div className="space-y-2">
                    <label className="grid gap-1 text-sm">
                      <span>{isPolicyNumberValue ? 'Marketplace policy number (use the last 15 characters if the form number is longer)' : 'Exact text read from the source'}</span>
                      <input className="h-10 rounded-md border bg-background px-3" type="text" maxLength={isPolicyNumberValue ? 15 : 160} autoComplete="off" value={observedValue} onChange={(event) => { setObservedValue(event.target.value); setSourceValueBlank(false); }} disabled={unableToReconcile || sourceValueBlank} />
                    </label>
                    <label className="flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={sourceValueBlank} onChange={(event) => { setSourceValueBlank(event.target.checked); if (event.target.checked) { setObservedValue(''); setUnableToReconcile(false); } }} />
                      The source text is blank
                    </label>
                  </div>
                ) : (
                <div className="space-y-2">
                  <label className="grid gap-1 text-sm">
                    <span>Whole-dollar amount read from the document</span>
                    <input className="h-10 rounded-md border bg-background px-3" type="number" min="0" step="1" value={observedValue} onChange={(event) => setObservedValue(event.target.value)} disabled={unableToReconcile || sourceValueBlank} />
                  </label>
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" checked={sourceValueBlank} onChange={(event) => { setSourceValueBlank(event.target.checked); if (event.target.checked) { setObservedValue(''); setUnableToReconcile(false); } }} />
                    The source field is blank
                  </label>
                </div>
                )}
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={unableToReconcile} onChange={(event) => { setUnableToReconcile(event.target.checked); if (event.target.checked) { setObservedValue(''); setSourceValueBlank(false); } }} />
                I could not reconcile this field with the source document
              </label>
              {signedUrl && (
                <div className="space-y-2">
                  <a className="text-sm underline" href={signedUrl} target="_blank" rel="noreferrer">Open document in a new tab</a>
                  <iframe title="Private Form 1095-A source document" src={signedUrl} className="h-[65vh] min-h-96 w-full rounded-md border" />
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={saving || !selectedStatement || !currentArtifact}>
                  {saving ? 'Saving review…' : 'Save independent comparison'}
                </Button>
                <span className="text-xs text-muted-foreground">Outcome is computed from your entry and the reported value. It cannot enable tax calculation.</span>
              </div>
              {selectedClaim.reviews.length > 0 && (
                <div className="space-y-2 border-t pt-4">
                  <h3 className="text-sm font-medium">Independent comparison history</h3>
                  {selectedClaim.reviews.map((review) => (
                    <p key={review.id} className="rounded-md border px-3 py-2 text-xs text-muted-foreground">
                      {sourceFieldsForStatement(selectedStatement).find((field) => field.value === review.sourceField)?.label ?? review.sourceField}
                      {review.month === null ? '' : ` · ${monthNames[review.month - 1]}`}
                      {' · '}{review.outcome.replaceAll('_', ' ')}
                      {review.sourcePage === null ? '' : ` · page ${review.sourcePage}`}
                      {' · '}{new Date(review.createdAt).toLocaleString()}
                    </p>
                  ))}
                </div>
              )}
            </form>
          )}
        </>
      )}
    </div>
  );
}
