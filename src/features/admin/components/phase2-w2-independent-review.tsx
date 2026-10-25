'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { PHASE2_W2_INDEPENDENT_REVIEW_FIELDS } from '@/engines/tax/accuracy/phase2-w2-review-fields';

type ReviewFieldDefinition = (typeof PHASE2_W2_INDEPENDENT_REVIEW_FIELDS)[number];
type ReviewField = ReviewFieldDefinition['field'];
type ReviewValueType = ReviewFieldDefinition['valueType'];
type ReviewOutcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';

interface ReviewRecord {
  readonly taxYear: number;
  readonly record: {
    readonly id: string;
    readonly employerId: string;
    readonly recipient: 'primary' | 'spouse';
    readonly reportingStatus: 'original' | 'corrected_replacement';
    readonly boxes: readonly {
      readonly field: ReviewField;
      readonly label: string;
      readonly valueType: ReviewValueType;
      readonly amountDollars: string | null;
      readonly occupationCodes: readonly string[] | null;
      readonly textValue: string | null;
    }[];
  };
  readonly sourceArtifact: {
    readonly id: string;
    readonly w2RecordId: string;
    readonly documentName: string;
    readonly pageLocator: string | null;
  };
  readonly reviews: readonly {
    readonly id: string;
    readonly sourceArtifactId: string;
    readonly sourceField: ReviewField;
    readonly outcome: ReviewOutcome;
    readonly sourcePage: number | null;
    readonly createdAt: string;
    readonly reviewStatus: 'current' | 'stale' | 'superseded';
  }[];
}

interface QueueResponse {
  readonly records: readonly ReviewRecord[];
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

function errorMessage(body: unknown): string {
  if (body !== null && typeof body === 'object') {
    const error = (body as Record<string, unknown>).error;
    if (typeof error === 'string') return error;
  }
  return 'The independent W-2 source review could not be completed.';
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function displayAmount(value: string | null): string {
  if (value === null) return 'Unresolved';
  const amount = Number(value);
  return Number.isFinite(amount)
    ? `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : 'Malformed persisted amount';
}

function displayBoxValue(box: ReviewRecord['record']['boxes'][number] | undefined): string {
  if (!box) return 'Unresolved';
  if (box.valueType === 'amount') return displayAmount(box.amountDollars);
  if (box.valueType === 'text') return box.textValue === null ? 'Unresolved' : box.textValue || 'Blank in saved record';
  if (box.occupationCodes === null) return 'Unresolved';
  return box.occupationCodes.length > 0 ? box.occupationCodes.join(', ') : 'No codes shown';
}

export function Phase2W2IndependentReview() {
  const [records, setRecords] = useState<ReviewRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [taxYear, setTaxYear] = useState(2025);
  const [selectedRecordKey, setSelectedRecordKey] = useState('');
  const [sourceField, setSourceField] = useState<ReviewField>(PHASE2_W2_INDEPENDENT_REVIEW_FIELDS[0].field);
  const [observedAmount, setObservedAmount] = useState('');
  const [observedText, setObservedText] = useState('');
  const [observedCodesText, setObservedCodesText] = useState('');
  const [unableToReconcile, setUnableToReconcile] = useState(false);
  const [sourcePage, setSourcePage] = useState('');
  const [signedUrl, setSignedUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedRecord = records.find((record) => `${record.record.id}:${record.sourceArtifact.id}` === selectedRecordKey);
  const selectedBox = selectedRecord?.record.boxes.find((box) => box.field === sourceField);
  const fieldReviews = selectedRecord?.reviews.filter((review) =>
    review.sourceArtifactId === selectedRecord.sourceArtifact.id && review.sourceField === sourceField) ?? [];

  function clearObservation() {
    setObservedAmount('');
    setObservedText('');
    setObservedCodesText('');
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
      const response = await fetch(`/api/ms-admin/tax-reviews/phase2-w2?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as QueueResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || !Array.isArray(result.records)) {
        throw new Error('The W-2 review queue returned an unexpected evidence status.');
      }
      setRecords((previous) => append ? [...previous, ...result.records] : [...result.records]);
      setNextCursor(result.nextCursor);
      if (result.records.length > 0 && !append) {
        const first = result.records[0];
        setSelectedRecordKey(`${first.record.id}:${first.sourceArtifact.id}`);
        setSourceField(first.record.boxes[0]?.field ?? PHASE2_W2_INDEPENDENT_REVIEW_FIELDS[0].field);
      }
      if (!append && result.records.length === 0) setSelectedRecordKey('');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'The W-2 review queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadQueue(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadQueue]);

  async function openSelectedSource() {
    if (!selectedRecord) return;
    setError('');
    setNotice('');
    setSignedUrl('');
    try {
      const query = new URLSearchParams({
        taxYear: String(taxYear),
        w2RecordId: selectedRecord.record.id,
        sourceArtifactId: selectedRecord.sourceArtifact.id,
      });
      const response = await fetch(`/api/ms-admin/tax-reviews/phase2-w2?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as DocumentResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || typeof result.signedUrl !== 'string') {
        throw new Error('The source document response returned an unexpected evidence status.');
      }
      setSignedUrl(result.signedUrl);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'The private W-2 source could not be opened.');
    }
  }

  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRecord) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const selectedDefinition = PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.find((field) => field.field === sourceField);
      if (!selectedDefinition || (selectedDefinition.taxYear !== undefined && selectedDefinition.taxYear !== taxYear)) {
        throw new Error('Choose a W-2 field that applies to the selected tax year.');
      }
      let observedOccupationCodes: readonly string[] | null | undefined;
      if (selectedDefinition.valueType === 'amount') {
        const amountPattern = /^\d+(?:\.\d{1,2})?$/;
        if (!unableToReconcile && !amountPattern.test(observedAmount.trim())) {
          throw new Error('Enter the non-negative amount you read from the source, with no more than two decimal places. Enter 0.00 if the box is blank.');
        }
      } else if (selectedDefinition.valueType === 'occupation_codes' && !unableToReconcile) {
        const codes = observedCodesText.trim()
          ? observedCodesText.split(/[,\s]+/).map((code) => code.trim()).filter(Boolean)
          : [];
        if (codes.length > 2 || codes.some((code) => !/^\d{3}$/.test(code)) || new Set(codes).size !== codes.length) {
          throw new Error('Enter zero, one, or two distinct three-digit codes exactly as printed in box 14b.');
        }
        observedOccupationCodes = codes;
      } else if (selectedDefinition.valueType === 'occupation_codes') {
        observedOccupationCodes = null;
      } else if (!unableToReconcile && selectedDefinition.field === 'employer_ein') {
        const digits = observedText.replace(/[\s-]/g, '');
        if (digits !== '' && !/^\d{9}$/.test(digits)) {
          throw new Error('Enter the nine-digit employer EIN shown in W-2 box b, with or without the hyphen.');
        }
      } else if (!unableToReconcile && /[\u0000-\u001f\u007f]/.test(observedText)) {
        throw new Error('Remove control characters from the employer value read from the W-2.');
      }
      const response = await fetch('/api/ms-admin/tax-reviews/phase2-w2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          w2RecordId: selectedRecord.record.id,
          sourceArtifactId: selectedRecord.sourceArtifact.id,
          sourceField,
          observedAmountDollars: selectedDefinition.valueType === 'amount' && !unableToReconcile ? observedAmount : null,
          ...(selectedDefinition.valueType === 'text' ? { observedText: unableToReconcile ? null : observedText } : {}),
          ...(selectedDefinition.valueType === 'occupation_codes' ? { observedOccupationCodes } : {}),
          unableToReconcile,
          sourcePage: sourcePage.trim() ? Number(sourcePage) : null,
        }),
      });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as { saved?: boolean; calculationPermitted?: boolean; verifiedFactCount?: number; review?: { outcome?: string } };
      if (result.saved !== true || result.calculationPermitted !== false || result.verifiedFactCount !== 0) {
        throw new Error('The saved result did not preserve its review-only status.');
      }
      setNotice(`Saved independent comparison: ${(result.review?.outcome ?? 'review recorded').replaceAll('_', ' ')}. No W-2 fact was verified for calculation.`);
      setObservedAmount('');
      setObservedText('');
      setObservedCodesText('');
      setUnableToReconcile(false);
      setSourcePage('');
      await loadQueue();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The W-2 source comparison could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  const recordKey = (record: ReviewRecord) => `${record.record.id}:${record.sourceArtifact.id}`;
  return (
    <div className="space-y-5">
      <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
        Compare one saved W-2 box with the linked private source. The server rechecks the file checksum, and the ledger stores value digests rather than source transcriptions. A match does not verify tax treatment, compensation classifications, or calculation readiness.
      </p>
      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">{notice}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-40 gap-1 text-sm">
          <span>Tax year</span>
          <select className="h-10 rounded-md border bg-background px-3" value={taxYear} onChange={(event) => {
            const nextYear = Number(event.target.value);
            clearObservation();
            setRecords([]);
            setSelectedRecordKey('');
            const firstField = PHASE2_W2_INDEPENDENT_REVIEW_FIELDS.find((field) => field.taxYear === undefined || field.taxYear === nextYear);
            if (firstField) setSourceField(firstField.field);
            setTaxYear(nextYear);
          }}>
            <option value={2024}>2024</option><option value={2025}>2025</option><option value={2026}>2026</option>
          </select>
        </label>
        {records.length > 0 && (
          <label className="grid min-w-64 flex-1 gap-1 text-sm">
            <span>W-2 and source document</span>
            <select className="h-10 rounded-md border bg-background px-3" value={selectedRecordKey} onChange={(event) => { clearObservation(); setSelectedRecordKey(event.target.value); }}>
              {records.map((record) => <option key={recordKey(record)} value={recordKey(record)}>{record.record.employerId} · {record.record.recipient} · {record.sourceArtifact.documentName}</option>)}
            </select>
          </label>
        )}
        <Button type="button" variant="outline" onClick={() => void loadQueue()} disabled={loading}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
        {nextCursor && <Button type="button" variant="outline" onClick={() => void loadQueue(nextCursor, true)} disabled={loading}>Load more</Button>}
      </div>
      {loading && records.length === 0 && <p role="status" className="text-sm text-muted-foreground">Loading W-2 source review queue…</p>}
      {!loading && records.length === 0 && <p className="text-sm text-muted-foreground">No W-2 records with valid linked source documents are available for review in {taxYear}.</p>}

      {selectedRecord && (
        <>
          <div className="grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-2">
            <p><span className="font-medium">Employer: </span>{selectedRecord.record.employerId}</p>
            <p><span className="font-medium">Record: </span>{selectedRecord.record.id.slice(0, 8)} · {selectedRecord.record.reportingStatus}</p>
            <p><span className="font-medium">Linked source: </span>{selectedRecord.sourceArtifact.documentName}{selectedRecord.sourceArtifact.pageLocator ? ` · ${selectedRecord.sourceArtifact.pageLocator}` : ''}</p>
            <Button type="button" variant="outline" onClick={() => void openSelectedSource()}>Open private source</Button>
          </div>
          <form onSubmit={(event) => void submitReview(event)} className="grid gap-4 rounded-md border p-4">
            <label className="grid gap-1 text-sm">
              <span>W-2 field</span>
              <select className="h-10 rounded-md border bg-background px-3" value={sourceField} onChange={(event) => { clearObservation(); setSourceField(event.target.value as ReviewField); }}>
                {PHASE2_W2_INDEPENDENT_REVIEW_FIELDS
                  .filter((field) => field.taxYear === undefined || field.taxYear === taxYear)
                  .map((field) => <option key={field.field} value={field.field}>{field.label}</option>)}
              </select>
            </label>
            <div className="rounded-md border bg-muted/20 p-3 text-sm">
              <span className="font-medium">Saved W-2 value: </span>{displayBoxValue(selectedBox)}
            </div>
            {selectedBox?.valueType === 'amount' ? (
              <>
                <label className="grid gap-1 text-sm">
                  <span>Amount shown in the source document (dollars)</span>
                  <input className="h-10 rounded-md border bg-background px-3" type="text" inputMode="decimal" value={observedAmount} onChange={(event) => setObservedAmount(event.target.value)} disabled={unableToReconcile} />
                </label>
                <p className="text-xs text-muted-foreground">Enter 0.00 when the box is blank. Compare the amount shown on the source page, not a re-computation of tax treatment.</p>
              </>
            ) : selectedBox?.valueType === 'occupation_codes' ? (
              <>
                <label className="grid gap-1 text-sm">
                  <span>Codes shown in box 14b (zero, one, or two; comma or space separated)</span>
                  <input className="h-10 rounded-md border bg-background px-3" type="text" value={observedCodesText} onChange={(event) => setObservedCodesText(event.target.value)} disabled={unableToReconcile} />
                </label>
                <p className="text-xs text-muted-foreground">Leave blank when box 14b is blank. Enter 000 exactly if it appears; source comparison does not decide whether an occupation qualifies.</p>
              </>
            ) : selectedBox?.valueType === 'text' ? (
              <>
                <label className="grid gap-1 text-sm">
                  <span>{sourceField === 'employer_ein' ? 'Employer EIN shown in W-2 box b' : 'Employer name shown in W-2 box c'}</span>
                  <input className="h-10 rounded-md border bg-background px-3" type="text" autoComplete="off" value={observedText} onChange={(event) => setObservedText(event.target.value)} disabled={unableToReconcile} />
                </label>
                <p className="text-xs text-muted-foreground">Compare the saved employer identifier to the linked W-2. The source comparison does not establish that every employer or payment source has been reported.</p>
              </>
            ) : null}
            <label className="grid gap-1 text-sm">
              <span>Source page (optional)</span>
              <input className="h-10 rounded-md border bg-background px-3" type="number" min="1" max="300" step="1" value={sourcePage} onChange={(event) => setSourcePage(event.target.value)} />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={unableToReconcile} onChange={(event) => { setUnableToReconcile(event.target.checked); if (event.target.checked) { setObservedAmount(''); setObservedText(''); setObservedCodesText(''); } }} />
              I could not reconcile this field to the source document
            </label>
            <Button type="submit" disabled={saving}>{saving ? 'Saving comparison…' : 'Save independent comparison'}</Button>
            {fieldReviews.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium">Prior comparisons for this source field</p>
                {fieldReviews.map((review) => <p key={review.id} className="rounded-md border px-3 py-2 text-xs text-muted-foreground">{review.outcome.replaceAll('_', ' ')} · {review.reviewStatus}{review.sourcePage === null ? '' : ` · page ${review.sourcePage}`} · {new Date(review.createdAt).toLocaleString()}</p>)}
              </div>
            )}
          </form>
          {signedUrl && (
            <div className="space-y-2">
              <a className="text-sm underline" href={signedUrl} target="_blank" rel="noreferrer">Open W-2 document in a new tab</a>
              <iframe title="Private W-2 source document" src={signedUrl} className="h-[65vh] min-h-96 w-full rounded-md border" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
