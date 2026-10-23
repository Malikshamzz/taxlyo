'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS,
  type Phase3ReceiptIndependentReviewField,
} from '@/engines/tax/accuracy/phase3-receipts-independent-review-contract';

type ReviewField = Phase3ReceiptIndependentReviewField;
type ReviewOutcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';

interface ReviewRecord {
  readonly taxYear: number;
  readonly record: {
    readonly id: string;
    readonly businessId: string;
    readonly fields: readonly {
      readonly field: ReviewField;
      readonly label: string;
      readonly kind: 'cents' | 'text' | 'boolean' | 'choice';
      readonly value: string | boolean | null;
      readonly options?: readonly string[];
    }[];
  };
  readonly sourceArtifact: {
    readonly id: string;
    readonly receiptRecordId: string;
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
  return 'The independent Schedule C receipt source review could not be completed.';
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function displayAmount(value: string | null): string {
  if (value === null) return 'Malformed persisted amount';
  const amount = Number(value);
  return Number.isFinite(amount)
    ? `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : 'Malformed persisted amount';
}

function displayReportedValue(field: NonNullable<ReviewRecord['record']['fields'][number]> | undefined): string {
  if (!field) return 'Field value unavailable';
  if (field.value === null) return 'Not provided';
  if (field.kind === 'cents') return displayAmount(typeof field.value === 'string' ? field.value : null);
  if (field.kind === 'boolean') return field.value === true ? 'Yes' : field.value === false ? 'No' : 'Malformed value';
  return String(field.value);
}

export function Phase3ReceiptsIndependentReview() {
  const [records, setRecords] = useState<ReviewRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [taxYear, setTaxYear] = useState(2025);
  const [selectedRecordKey, setSelectedRecordKey] = useState('');
  const [sourceField, setSourceField] = useState<ReviewField>(PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS[0].field);
  const [observedAmount, setObservedAmount] = useState('');
  const [unableToReconcile, setUnableToReconcile] = useState(false);
  const [sourcePage, setSourcePage] = useState('');
  const [signedUrl, setSignedUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedRecord = records.find((record) => `${record.record.id}:${record.sourceArtifact.id}` === selectedRecordKey);
  const selectedField = selectedRecord?.record.fields.find((field) => field.field === sourceField);
  const fieldReviews = selectedRecord?.reviews.filter((review) =>
    review.sourceArtifactId === selectedRecord.sourceArtifact.id && review.sourceField === sourceField) ?? [];

  function clearObservation() {
    setObservedAmount('');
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
      const response = await fetch(`/api/ms-admin/tax-reviews/phase3-receipts?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as QueueResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || !Array.isArray(result.records)) {
        throw new Error('The Schedule C receipt review queue returned an unexpected evidence status.');
      }
      setRecords((previous) => append ? [...previous, ...result.records] : [...result.records]);
      setNextCursor(result.nextCursor);
      if (result.records.length > 0 && !append) {
        const first = result.records[0];
        setSelectedRecordKey(`${first.record.id}:${first.sourceArtifact.id}`);
        setSourceField(first.record.fields[0]?.field ?? PHASE3_RECEIPTS_INDEPENDENT_REVIEW_FIELDS[0].field);
      }
      if (!append && result.records.length === 0) setSelectedRecordKey('');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'The Schedule C receipt review queue could not be loaded.');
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
        receiptRecordId: selectedRecord.record.id,
        sourceArtifactId: selectedRecord.sourceArtifact.id,
      });
      const response = await fetch(`/api/ms-admin/tax-reviews/phase3-receipts?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as DocumentResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || typeof result.signedUrl !== 'string') {
        throw new Error('The source document response returned an unexpected evidence status.');
      }
      setSignedUrl(result.signedUrl);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'The private Schedule C source could not be opened.');
    }
  }

  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRecord) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (!selectedField) throw new Error('Choose a source field to compare.');
      if (!unableToReconcile && selectedField.kind === 'cents' && !/^\d+(?:\.\d{1,2})?$/.test(observedAmount.trim())) {
        throw new Error('Enter the non-negative amount shown in the source, with no more than two decimal places.');
      }
      if (!unableToReconcile && selectedField.kind !== 'cents' && observedAmount === '') {
        throw new Error('Enter the source value or choose not provided.');
      }
      const response = await fetch('/api/ms-admin/tax-reviews/phase3-receipts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          receiptRecordId: selectedRecord.record.id,
          sourceArtifactId: selectedRecord.sourceArtifact.id,
          sourceField,
          ...(selectedField.kind === 'cents'
            ? { observedAmountDollars: unableToReconcile ? null : observedAmount }
            : {
                observedValue: unableToReconcile
                  ? null
                  : observedAmount === '__null__'
                    ? '__null__'
                    : selectedField.kind === 'boolean'
                      ? observedAmount === 'true'
                      : observedAmount,
              }),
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
      const savedNotice = `Saved independent comparison: ${(result.review?.outcome ?? 'review recorded').replaceAll('_', ' ')}. No receipt fact was verified for calculation.`;
      clearObservation();
      await loadQueue();
      setNotice(savedNotice);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The Schedule C receipt comparison could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  const recordKey = (record: ReviewRecord) => `${record.record.id}:${record.sourceArtifact.id}`;
  return (
    <div className="space-y-5">
      <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
        Compare saved Schedule C receipt and 2025 Part III workpaper fields with the linked private source. The server rechecks the file checksum, and the append-only ledger stores value digests rather than transcriptions. A match does not establish completeness, tax classification, inventory treatment, or calculation readiness.
      </p>
      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">{notice}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-40 gap-1 text-sm">
          <span>Tax year</span>
          <select className="h-10 rounded-md border bg-background px-3" value={taxYear} onChange={(event) => { clearObservation(); setRecords([]); setSelectedRecordKey(''); setTaxYear(Number(event.target.value)); }}>
            <option value={2024}>2024</option><option value={2025}>2025</option><option value={2026}>2026</option>
          </select>
        </label>
        {records.length > 0 && (
          <label className="grid min-w-64 flex-1 gap-1 text-sm">
            <span>Schedule C record and source document</span>
            <select className="h-10 rounded-md border bg-background px-3" value={selectedRecordKey} onChange={(event) => { clearObservation(); setSelectedRecordKey(event.target.value); }}>
              {records.map((record) => <option key={recordKey(record)} value={recordKey(record)}>{record.sourceArtifact.documentName} · receipt {record.record.id.slice(0, 8)} · {record.sourceArtifact.pageLocator ?? 'linked source'}</option>)}
            </select>
          </label>
        )}
        <Button type="button" variant="outline" onClick={() => void loadQueue()} disabled={loading}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
        {nextCursor && <Button type="button" variant="outline" onClick={() => void loadQueue(nextCursor, true)} disabled={loading}>Load more</Button>}
      </div>
      {loading && records.length === 0 && <p role="status" className="text-sm text-muted-foreground">Loading Schedule C receipt source review queue…</p>}
      {!loading && records.length === 0 && <p className="text-sm text-muted-foreground">No Schedule C receipt records with valid linked source documents are available for review in {taxYear}.</p>}

      {selectedRecord && (
        <>
          <div className="grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-2">
            <p><span className="font-medium">Business record: </span>{selectedRecord.record.businessId}</p>
            <p><span className="font-medium">Receipt record: </span>{selectedRecord.record.id}</p>
            <p><span className="font-medium">Linked source: </span>{selectedRecord.sourceArtifact.documentName}{selectedRecord.sourceArtifact.pageLocator ? ` · ${selectedRecord.sourceArtifact.pageLocator}` : ''}</p>
            <Button type="button" variant="outline" onClick={() => void openSelectedSource()}>Open private source</Button>
          </div>
          <form onSubmit={(event) => void submitReview(event)} className="grid gap-4 rounded-md border p-4">
            <label className="grid gap-1 text-sm">
              <span>Schedule C receipt or Part III workpaper field</span>
              <select className="h-10 rounded-md border bg-background px-3" value={sourceField} onChange={(event) => { clearObservation(); setSourceField(event.target.value as ReviewField); }}>
                {(selectedRecord?.record.fields ?? []).map((field) => <option key={field.field} value={field.field}>{field.label}</option>)}
              </select>
            </label>
            <div className="rounded-md border bg-muted/20 p-3 text-sm">
              <span className="font-medium">Saved value: </span>{displayReportedValue(selectedField)}
            </div>
            {selectedField?.kind === 'cents' ? (
              <label className="grid gap-1 text-sm">
                <span>Amount shown in the source document (dollars)</span>
                <input className="h-10 rounded-md border bg-background px-3" type="text" inputMode="decimal" value={observedAmount} onChange={(event) => setObservedAmount(event.target.value)} disabled={unableToReconcile} />
              </label>
            ) : selectedField?.kind === 'boolean' || selectedField?.kind === 'choice' ? (
              <label className="grid gap-1 text-sm">
                <span>Value shown in the source document</span>
                <select className="h-10 rounded-md border bg-background px-3" value={observedAmount} onChange={(event) => setObservedAmount(event.target.value)} disabled={unableToReconcile}>
                  <option value="">Choose a source value…</option>
                  {selectedField.kind === 'boolean'
                    ? <><option value="true">Yes</option><option value="false">No</option></>
                    : selectedField.options?.map((option) => <option key={option} value={option}>{option.replaceAll('_', ' ')}</option>)}
                  <option value="__null__">Not provided on source</option>
                </select>
              </label>
            ) : (
              <label className="grid gap-1 text-sm">
                <span>Text shown in the source document</span>
                <input className="h-10 rounded-md border bg-background px-3" type="text" value={observedAmount === '__null__' ? '' : observedAmount} onChange={(event) => setObservedAmount(event.target.value)} disabled={unableToReconcile || observedAmount === '__null__'} />
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <input type="checkbox" checked={observedAmount === '__null__'} onChange={(event) => setObservedAmount(event.target.checked ? '__null__' : '')} disabled={unableToReconcile} />
                  Not provided on source
                </span>
              </label>
            )}
            <p className="text-xs text-muted-foreground">Compare only the selected value shown on the source page; this review does not decide tax treatment, completeness, or calculation eligibility.</p>
            <label className="grid gap-1 text-sm">
              <span>Source page (optional)</span>
              <input className="h-10 rounded-md border bg-background px-3" type="number" min="1" max="300" step="1" value={sourcePage} onChange={(event) => setSourcePage(event.target.value)} />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={unableToReconcile} onChange={(event) => { setUnableToReconcile(event.target.checked); if (event.target.checked) setObservedAmount(''); }} />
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
              <a className="text-sm underline" href={signedUrl} target="_blank" rel="noreferrer">Open Schedule C source document in a new tab</a>
              <iframe title="Private Schedule C receipt source document" src={signedUrl} className="h-[65vh] min-h-96 w-full rounded-md border" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
