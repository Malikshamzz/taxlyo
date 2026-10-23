'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';

type FieldType = 'date' | 'boolean' | 'integer' | 'enum' | 'json';
type FieldValue = string | number | boolean | null | Readonly<Record<string, unknown>> | readonly unknown[];

interface ReviewField {
  readonly field: string;
  readonly label: string;
  readonly type: FieldType;
  readonly options?: readonly string[];
  readonly unit?: 'cents' | 'nights' | 'months';
  readonly value: FieldValue;
}

interface HouseholdReview {
  readonly id: string;
  readonly label: string;
  readonly fields: readonly ReviewField[];
  readonly sourceArtifacts: readonly { readonly id: string }[];
  readonly reviews: readonly {
    readonly id: string;
    readonly sourceArtifactId: string;
    readonly sourceField: string;
    readonly outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
    readonly sourcePage: number | null;
    readonly createdAt: string;
    readonly reviewStatus: 'current' | 'stale' | 'superseded';
  }[];
}

interface QueueResponse {
  readonly claims: readonly HouseholdReview[];
  readonly nextCursor: string | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

type KidnappingStatusKind = 'head_of_household' | 'qualifying_surviving_spouse';
type KidnappingStatusFinding = 'would_have_qualified' | 'would_not_have_qualified' | 'unable_to_determine';

interface KidnappingStatusReview {
  readonly statusKind: KidnappingStatusKind;
  readonly finding: KidnappingStatusFinding;
  readonly kidnappingEvidenceReviewed: boolean;
  readonly sourcePage: number | null;
  readonly createdAt: string;
  readonly reviewStatus: 'current' | 'stale';
}

interface DocumentResponse {
  readonly signedUrl: string;
  readonly expiresInSeconds: number;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

function errorMessage(body: unknown): string {
  if (body !== null && typeof body === 'object') {
    const record = body as Record<string, unknown>;
    if (typeof record.error === 'string') return record.error;
  }
  return 'The household source review could not be completed.';
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function displayValue(field: ReviewField | undefined): string {
  if (!field || field.value === null) return 'Blank or not reported';
  if (field.type === 'json') return JSON.stringify(field.value, null, 2);
  if (typeof field.value === 'boolean') return field.value ? 'Yes' : 'No';
  if (field.type === 'integer' && field.unit === 'cents' && typeof field.value === 'number') {
    const dollars = Math.floor(field.value / 100);
    const cents = String(field.value % 100).padStart(2, '0');
    return `$${dollars.toLocaleString('en-US')}.${cents}`;
  }
  if (field.type === 'integer' && typeof field.value === 'number') {
    return `${field.value.toLocaleString('en-US')} ${field.unit ?? ''}`.trim();
  }
  return String(field.value).replaceAll('_', ' ');
}

function fieldApiPath(memberId: string, sourceArtifactId: string, taxYear: number) {
  const query = new URLSearchParams({ taxYear: String(taxYear), householdMemberId: memberId, sourceArtifactId });
  return `/api/ms-admin/tax-reviews/phase1-household?${query.toString()}`;
}

export function Phase1HouseholdIndependentReview() {
  const [claims, setClaims] = useState<HouseholdReview[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [selectedArtifactId, setSelectedArtifactId] = useState('');
  const [sourceField, setSourceField] = useState('');
  const [taxYear, setTaxYear] = useState(2025);
  const [observedValue, setObservedValue] = useState('');
  const [sourceIsBlank, setSourceIsBlank] = useState(false);
  const [unableToReconcile, setUnableToReconcile] = useState(false);
  const [sourcePage, setSourcePage] = useState('');
  const [signedUrl, setSignedUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [kidnappingStatusKind, setKidnappingStatusKind] = useState<KidnappingStatusKind>('head_of_household');
  const [kidnappingStatusFinding, setKidnappingStatusFinding] = useState<KidnappingStatusFinding | ''>('');
  const [kidnappingEvidenceReviewed, setKidnappingEvidenceReviewed] = useState(false);
  const [kidnappingStatusSourcePage, setKidnappingStatusSourcePage] = useState('');
  const [kidnappingStatusReviews, setKidnappingStatusReviews] = useState<KidnappingStatusReview[]>([]);
  const [kidnappingStatusLoading, setKidnappingStatusLoading] = useState(false);
  const [savingKidnappingStatus, setSavingKidnappingStatus] = useState(false);

  const selectedMember = claims.find((claim) => claim.id === selectedMemberId);
  const selectedField = selectedMember?.fields.find((field) => field.field === sourceField);
  const currentArtifact = selectedMember?.sourceArtifacts.find((artifact) => artifact.id === selectedArtifactId);
  const fieldReviews = selectedMember?.reviews
    .filter((review) => review.sourceArtifactId === selectedArtifactId && review.sourceField === sourceField) ?? [];
  const selectedMemberIsKidnapping = selectedMember?.fields.find((field) => field.field === 'qualifying_child_residency_exception')?.value === 'kidnapping'
    && selectedMember.fields.some((field) => field.field === 'qualifying_child_kidnapping_facts'
      && field.value !== null && typeof field.value === 'object');

  function clearObservation() {
    setObservedValue('');
    setSourceIsBlank(false);
    setUnableToReconcile(false);
    setSourcePage('');
    setSignedUrl('');
    setNotice('');
  }

  const loadQueue = useCallback(async (afterId?: string, append = false) => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ taxYear: String(taxYear) });
      if (afterId) query.set('afterId', afterId);
      const response = await fetch(`/api/ms-admin/tax-reviews/phase1-household?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as QueueResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || !Array.isArray(result.claims)) {
        throw new Error('The household review queue returned an unexpected evidence status.');
      }
      setClaims((previous) => append ? [...previous, ...result.claims] : [...result.claims]);
      setNextCursor(result.nextCursor);
      if (result.claims.length > 0 && !append) {
        const first = result.claims[0];
        setKidnappingStatusFinding('');
        setKidnappingEvidenceReviewed(false);
        setKidnappingStatusSourcePage('');
        setKidnappingStatusReviews([]);
        setSelectedMemberId(first.id);
        setSelectedArtifactId(first.sourceArtifacts[0]?.id ?? '');
        setSourceField(first.fields[0]?.field ?? '');
      }
      if (!append && result.claims.length === 0) {
        setKidnappingStatusFinding('');
        setKidnappingEvidenceReviewed(false);
        setKidnappingStatusSourcePage('');
        setKidnappingStatusReviews([]);
        setSelectedMemberId('');
        setSelectedArtifactId('');
        setSourceField('');
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'The household review queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [taxYear]);

  const loadKidnappingStatusReviews = useCallback(async () => {
    const queueMember = claims.find((claim) => claim.id === selectedMemberId);
    const queueIsKidnapping = queueMember?.fields.find((field) => field.field === 'qualifying_child_residency_exception')?.value === 'kidnapping'
      && queueMember.fields.some((field) => field.field === 'qualifying_child_kidnapping_facts'
        && field.value !== null && typeof field.value === 'object');
    if (!queueIsKidnapping || !selectedMemberId) {
      setKidnappingStatusReviews([]);
      return;
    }
    setKidnappingStatusLoading(true);
    try {
      const query = new URLSearchParams({ taxYear: String(taxYear), householdMemberId: selectedMemberId });
      const response = await fetch(`/api/ms-admin/tax-reviews/phase1-kidnapping-status?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as { readonly reviews?: unknown; readonly calculationPermitted?: unknown; readonly verifiedFactCount?: unknown };
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || !Array.isArray(result.reviews)) {
        throw new Error('The kidnapping status queue returned an unexpected review-only status.');
      }
      setKidnappingStatusReviews(result.reviews as KidnappingStatusReview[]);
    } catch (loadError) {
      setKidnappingStatusReviews([]);
      setError(loadError instanceof Error ? loadError.message : 'Kidnapping status review history could not be loaded.');
    } finally {
      setKidnappingStatusLoading(false);
    }
  }, [claims, selectedMemberId, taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadQueue(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadQueue]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadKidnappingStatusReviews(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadKidnappingStatusReviews]);

  async function openSelectedSource() {
    if (!selectedMember || !currentArtifact) return;
    setError('');
    setNotice('');
    setSignedUrl('');
    try {
      const response = await fetch(fieldApiPath(selectedMember.id, currentArtifact.id, taxYear), { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as DocumentResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || typeof result.signedUrl !== 'string') {
        throw new Error('The document response did not retain the review-only status.');
      }
      setSignedUrl(result.signedUrl);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'The private household source could not be opened.');
    }
  }

  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMember || !selectedField || !currentArtifact) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      let typedObservation: FieldValue = null;
      if (!unableToReconcile && !sourceIsBlank) {
        if (selectedField.type === 'boolean') {
          if (observedValue !== 'true' && observedValue !== 'false') throw new Error('Choose true or false, or mark the source field blank.');
          typedObservation = observedValue === 'true';
        } else if (selectedField.type === 'integer') {
          const parsed = Number(observedValue);
          if (observedValue.trim() === '' || !Number.isSafeInteger(parsed) || parsed < 0) {
            throw new Error('Enter a non-negative whole number, or mark the source field blank.');
          }
          typedObservation = parsed;
        } else if (selectedField.type === 'json') {
          try {
            typedObservation = JSON.parse(observedValue) as FieldValue;
          } catch {
            throw new Error('Enter a valid JSON value for this structured source package.');
          }
        } else {
          if (observedValue.trim() === '') throw new Error('Enter the source value, or mark the source field blank.');
          typedObservation = observedValue;
        }
      }
      const parsedPage = sourcePage.trim() === '' ? null : Number(sourcePage);
      if (parsedPage !== null && (!Number.isInteger(parsedPage) || parsedPage < 1 || parsedPage > 300)) {
        throw new Error('Page number must be between 1 and 300.');
      }

      const response = await fetch('/api/ms-admin/tax-reviews/phase1-household', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          householdMemberId: selectedMember.id,
          sourceArtifactId: currentArtifact.id,
          sourceField,
          observedValue: typedObservation,
          unableToReconcile,
          sourcePage: parsedPage,
        }),
      });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as { readonly calculationPermitted?: unknown; readonly verifiedFactCount?: unknown; readonly review?: { readonly outcome?: string } };
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || typeof result.review?.outcome !== 'string') {
        throw new Error('The saved comparison returned an unexpected evidence status.');
      }
      setNotice(`Comparison saved: ${result.review.outcome.replaceAll('_', ' ')}. No fact was verified for calculation.`);
      clearObservation();
      await loadQueue();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The independent comparison could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function submitKidnappingStatusReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedMember || !currentArtifact || !selectedMemberIsKidnapping) return;
    if (!kidnappingStatusFinding) {
      setError('Choose a status finding before saving the adjudication.');
      return;
    }
    const parsedPage = kidnappingStatusSourcePage.trim() === '' ? null : Number(kidnappingStatusSourcePage);
    if (parsedPage !== null && (!Number.isInteger(parsedPage) || parsedPage < 1 || parsedPage > 300)) {
      setError('Status review page number must be between 1 and 300.');
      return;
    }
    setSavingKidnappingStatus(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/ms-admin/tax-reviews/phase1-kidnapping-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          householdMemberId: selectedMember.id,
          sourceArtifactId: currentArtifact.id,
          statusKind: kidnappingStatusKind,
          finding: kidnappingStatusFinding,
          kidnappingEvidenceReviewed,
          sourcePage: parsedPage,
        }),
      });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as { readonly calculationPermitted?: unknown; readonly verifiedFactCount?: unknown; readonly review?: { readonly finding?: string; readonly kidnappingEvidenceReviewed?: unknown } };
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || typeof result.review?.finding !== 'string'
        || typeof result.review.kidnappingEvidenceReviewed !== 'boolean') {
        throw new Error('The saved kidnapping status finding returned an unexpected review-only status.');
      }
      setNotice(`Status finding saved: ${result.review.finding.replaceAll('_', ' ')}. Evidence review ${result.review.kidnappingEvidenceReviewed ? 'confirmed' : 'not confirmed'}; the status finding only applies while its evidence and reviewed family facts remain current.`);
      setKidnappingStatusFinding('');
      setKidnappingEvidenceReviewed(false);
      setKidnappingStatusSourcePage('');
      await loadKidnappingStatusReviews();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The kidnapping status finding could not be saved.');
    } finally {
      setSavingKidnappingStatus(false);
    }
  }

  const latestReview = fieldReviews[0];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          <span>Tax year</span>
          <select className="h-10 rounded-md border bg-background px-3" value={taxYear} onChange={(event) => {
            const value = Number(event.target.value);
            setTaxYear(value);
            setClaims([]);
            setKidnappingStatusFinding('');
            setKidnappingEvidenceReviewed(false);
            setKidnappingStatusSourcePage('');
            setKidnappingStatusReviews([]);
            setSelectedMemberId('');
            setSelectedArtifactId('');
            setSourceField('');
            clearObservation();
          }}>
            {[2024, 2025, 2026].map((year) => <option key={year} value={year}>{year}</option>)}
          </select>
        </label>
        <Button type="button" variant="outline" onClick={() => void loadQueue()} disabled={loading}>Refresh queue</Button>
        {nextCursor && <Button type="button" variant="outline" onClick={() => void loadQueue(nextCursor, true)} disabled={loading}>Load more</Button>}
      </div>

      <p className="text-sm text-muted-foreground">
        Scalar fields and four bounded structured packages are available here, including temporary absences, kidnapping facts, competing claimants, and IRC §152(e). Structured source values use JSON; competing-claimant row IDs are redacted as ordered labels and are excluded from comparison digests. Every comparison is evidence only; it does not verify identity, dependency eligibility, tax treatment, or calculation permission.
      </p>
      {loading && <p className="text-sm text-muted-foreground">Loading private household source queue…</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border p-3 text-sm">{notice}</p>}

      {claims.length === 0 && !loading && !error && (
        <p className="rounded-md border p-4 text-sm text-muted-foreground">No other-owner household rows with a valid linked private source are available for review.</p>
      )}

      {claims.length > 0 && (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <label className="grid gap-1 text-sm">
              <span>Household row</span>
              <select className="h-10 rounded-md border bg-background px-3" value={selectedMemberId} onChange={(event) => {
                clearObservation();
                setKidnappingStatusFinding('');
                setKidnappingEvidenceReviewed(false);
                setKidnappingStatusSourcePage('');
                setKidnappingStatusReviews([]);
                const member = claims.find((claim) => claim.id === event.target.value);
                setSelectedMemberId(event.target.value);
                setSelectedArtifactId(member?.sourceArtifacts[0]?.id ?? '');
                setSourceField(member?.fields[0]?.field ?? '');
              }}>
                {claims.map((claim) => <option key={claim.id} value={claim.id}>{claim.label}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              <span>Linked private document</span>
              <select className="h-10 rounded-md border bg-background px-3" value={selectedArtifactId} onChange={(event) => {
                clearObservation();
                setKidnappingStatusFinding('');
                setKidnappingEvidenceReviewed(false);
                setKidnappingStatusSourcePage('');
                setSelectedArtifactId(event.target.value);
              }}>
                {selectedMember?.sourceArtifacts.map((artifact, index) => <option key={artifact.id} value={artifact.id}>Document {index + 1}</option>)}
              </select>
            </label>
            <div className="flex items-end">
              <Button type="button" variant="outline" onClick={() => void openSelectedSource()} disabled={!currentArtifact || loading}>Open private source</Button>
            </div>
          </div>

          {selectedMember && selectedField && (
            <form onSubmit={(event) => void submitReview(event)} className="grid gap-4 rounded-md border p-4">
              <div className="grid gap-3 md:grid-cols-2">
                <label className="grid gap-1 text-sm">
                  <span>Reported field</span>
                  <select className="h-10 rounded-md border bg-background px-3" value={sourceField} onChange={(event) => {
                    clearObservation();
                    setSourceField(event.target.value);
                  }}>
                    {selectedMember.fields.map((field) => <option key={field.field} value={field.field}>{field.label}</option>)}
                  </select>
                </label>
                <div className="rounded-md border bg-muted/20 p-3 text-sm">
                  <span className="font-medium">Persisted taxpayer value: </span>
                  <span className={selectedField.type === 'json' ? 'mt-2 block whitespace-pre-wrap break-words font-mono text-xs' : undefined}>
                    {displayValue(selectedField)}
                  </span>
                </div>

                {selectedField.type === 'boolean' ? (
                  <label className="grid gap-1 text-sm">
                    <span>Value read from source</span>
                    <select className="h-10 rounded-md border bg-background px-3" value={observedValue} onChange={(event) => setObservedValue(event.target.value)} disabled={unableToReconcile || sourceIsBlank}>
                      <option value="">Choose…</option>
                      <option value="true">Yes</option>
                      <option value="false">No</option>
                    </select>
                  </label>
                ) : selectedField.type === 'enum' ? (
                  <label className="grid gap-1 text-sm">
                    <span>Value read from source</span>
                    <select className="h-10 rounded-md border bg-background px-3" value={observedValue} onChange={(event) => setObservedValue(event.target.value)} disabled={unableToReconcile || sourceIsBlank}>
                      <option value="">Choose…</option>
                      {selectedField.options?.map((option) => <option key={option} value={option}>{option.replaceAll('_', ' ')}</option>)}
                    </select>
                  </label>
                ) : selectedField.type === 'json' ? (
                  <label className="grid gap-1 text-sm md:col-span-2">
                    <span>Structured value read from source (JSON)</span>
                    <textarea
                      className="min-h-48 rounded-md border bg-background px-3 py-2 font-mono text-xs"
                      value={observedValue}
                      onChange={(event) => setObservedValue(event.target.value)}
                      disabled={unableToReconcile || sourceIsBlank}
                      placeholder='{"field":"source value"}'
                    />
                  </label>
                ) : (
                  <label className="grid gap-1 text-sm">
                    <span>{selectedField.type === 'date' ? 'Date read from source' : `Whole number read from source${selectedField.unit ? ` (${selectedField.unit})` : ''}`}</span>
                    <input
                      className="h-10 rounded-md border bg-background px-3"
                      type={selectedField.type === 'date' ? 'date' : 'number'}
                      min={selectedField.type === 'integer' ? '0' : undefined}
                      max={selectedField.unit === 'nights' ? '366' : selectedField.unit === 'months' ? '12' : undefined}
                      step={selectedField.type === 'integer' ? '1' : undefined}
                      value={observedValue}
                      onChange={(event) => setObservedValue(event.target.value)}
                      disabled={unableToReconcile || sourceIsBlank}
                    />
                  </label>
                )}
                <label className="grid gap-1 text-sm">
                  <span>Source page (optional)</span>
                  <input className="h-10 rounded-md border bg-background px-3" type="number" min="1" max="300" step="1" value={sourcePage} onChange={(event) => setSourcePage(event.target.value)} disabled={unableToReconcile} />
                </label>
              </div>

              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={sourceIsBlank} onChange={(event) => {
                  setSourceIsBlank(event.target.checked);
                  if (event.target.checked) setObservedValue('');
                }} disabled={unableToReconcile} />
                The linked source field is blank
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={unableToReconcile} onChange={(event) => {
                  setUnableToReconcile(event.target.checked);
                  if (event.target.checked) {
                    setObservedValue('');
                    setSourceIsBlank(false);
                  }
                }} />
                I could not reconcile this field with the source document
              </label>

              {signedUrl && (
                <div className="space-y-2">
                  <a className="text-sm underline" href={signedUrl} target="_blank" rel="noreferrer">Open document in a new tab</a>
                  <iframe title="Private household source document" src={signedUrl} className="h-[65vh] min-h-96 w-full rounded-md border" />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={saving || loading || !currentArtifact}>
                  {saving ? 'Saving comparison…' : 'Save independent comparison'}
                </Button>
                <span className="text-xs text-muted-foreground">Outcome is computed from the persisted and transcribed values. It cannot enable tax calculation.</span>
              </div>

              {latestReview && (
                <div className="space-y-2 border-t pt-4">
                  <h3 className="text-sm font-medium">Comparison history for this field and document</h3>
                  {fieldReviews.map((review) => (
                    <p key={review.id} className="rounded-md border px-3 py-2 text-xs text-muted-foreground">
                      {review.outcome.replaceAll('_', ' ')} · {review.reviewStatus}
                      {review.sourcePage === null ? '' : ` · page ${review.sourcePage}`}
                      {' · '}{new Date(review.createdAt).toLocaleString()}
                    </p>
                  ))}
                </div>
              )}
            </form>
          )}

          {selectedMember && selectedMemberIsKidnapping && (
            <section className="space-y-4 rounded-md border border-amber-500/30 bg-amber-500/5 p-4">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">Separate kidnapped-child status adjudication</h3>
                <p className="text-sm text-muted-foreground">
                  Record whether the child would have met the distinct HOH qualifying-person or QSS child test. Review the linked evidence and all relevant persisted family facts first. This judgment is separate from source transcription; an uncertain result remains unresolved and cannot enable filing calculations.
                </p>
              </div>

              {kidnappingStatusLoading ? (
                <p className="text-sm text-muted-foreground">Loading status review history…</p>
              ) : kidnappingStatusReviews.length > 0 ? (
                <div className="space-y-2">
                  {kidnappingStatusReviews.map((review) => (
                    <p key={review.statusKind} className="rounded-md border bg-background px-3 py-2 text-xs text-muted-foreground">
                      {review.statusKind === 'head_of_household' ? 'HOH qualifying-person test' : 'QSS child test'}: {review.finding.replaceAll('_', ' ')} · {review.reviewStatus}
                      {' · Evidence '}{review.kidnappingEvidenceReviewed ? 'reviewed and affirmed' : 'not confirmed'}
                      {review.sourcePage === null ? '' : ` · page ${review.sourcePage}`}
                      {' · '}{new Date(review.createdAt).toLocaleString()}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">No current status-specific adjudication is recorded for this household row.</p>
              )}

              <form onSubmit={(event) => void submitKidnappingStatusReview(event)} className="grid gap-3 md:grid-cols-3">
                <label className="grid gap-1 text-sm">
                  <span>Status test</span>
                  <select className="h-10 rounded-md border bg-background px-3" value={kidnappingStatusKind} onChange={(event) => {
                    setKidnappingStatusKind(event.target.value as KidnappingStatusKind);
                    setKidnappingStatusFinding('');
                    setKidnappingEvidenceReviewed(false);
                    setKidnappingStatusSourcePage('');
                  }}>
                    <option value="head_of_household">HOH qualifying-person test</option>
                    <option value="qualifying_surviving_spouse">QSS child test</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  <span>Reviewer finding</span>
                  <select className="h-10 rounded-md border bg-background px-3" value={kidnappingStatusFinding} onChange={(event) => setKidnappingStatusFinding(event.target.value as KidnappingStatusFinding)}>
                    <option value="">Choose…</option>
                    <option value="would_have_qualified">Would have qualified</option>
                    <option value="would_not_have_qualified">Would not have qualified</option>
                    <option value="unable_to_determine">Unable to determine</option>
                  </select>
                </label>
                <label className="grid gap-1 text-sm">
                  <span>Supporting source page (optional)</span>
                  <input className="h-10 rounded-md border bg-background px-3" type="number" min="1" max="300" step="1" value={kidnappingStatusSourcePage} onChange={(event) => setKidnappingStatusSourcePage(event.target.value)} />
                </label>
                <label className="md:col-span-3 flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={kidnappingEvidenceReviewed}
                    onChange={(event) => setKidnappingEvidenceReviewed(event.target.checked)}
                  />
                  <span>I independently reviewed the linked evidence and affirm that the reported kidnapping facts are sufficiently supported for this tax year. Without this attestation, the status finding remains blocked from the family-status preview.</span>
                </label>
                <div className="md:col-span-3">
                  <Button type="submit" disabled={savingKidnappingStatus || kidnappingStatusLoading || loading || !currentArtifact}>
                    {savingKidnappingStatus ? 'Saving status finding…' : 'Save separate status finding'}
                  </Button>
                </div>
              </form>
            </section>
          )}
        </>
      )}
    </div>
  );
}
