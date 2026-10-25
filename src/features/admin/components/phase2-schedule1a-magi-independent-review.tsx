'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS } from '@/engines/tax/accuracy/phase2-schedule1a-magi-review-fields';

type ReviewField = (typeof PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS)[number]['field'];
type ReviewOutcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';

interface ReviewRecord {
  readonly taxYear: number;
  readonly factsRecord: {
    readonly id: string;
    readonly fields: readonly {
      readonly field: ReviewField;
      readonly label: string;
      readonly status: 'reported' | 'unresolved' | 'malformed';
      readonly amountDollars: string | null;
    }[];
  };
  readonly sourceArtifact: {
    readonly id: string;
    readonly factsRecordId: string;
    readonly documentName: string;
    readonly pageLocator: string | null;
  };
  readonly reviews: readonly {
    readonly id: string;
    readonly sourceArtifactId: string;
    readonly sourceField: ReviewField;
    readonly outcome: ReviewOutcome;
    readonly sourcePage: number;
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
  return 'The independent MAGI source review could not be completed.';
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function displayFieldAmount(amountDollars: string | null, status: 'reported' | 'unresolved' | 'malformed'): string {
  if (status === 'unresolved') return 'Unresolved';
  if (status === 'malformed' || amountDollars === null) return 'Malformed saved amount';
  const amount = Number(amountDollars);
  return Number.isFinite(amount)
    ? `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : 'Malformed saved amount';
}

export function Phase2Schedule1AMagiIndependentReview() {
  const [records, setRecords] = useState<ReviewRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [taxYear, setTaxYear] = useState(2025);
  const [selectedRecordKey, setSelectedRecordKey] = useState('');
  const [sourceField, setSourceField] = useState<ReviewField>(PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS[0].field);
  const [observedAmount, setObservedAmount] = useState('');
  const [unableToReconcile, setUnableToReconcile] = useState(false);
  const [sourcePage, setSourcePage] = useState('');
  const [signedUrl, setSignedUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedRecord = records.find((record) => `${record.factsRecord.id}:${record.sourceArtifact.id}` === selectedRecordKey);
  const selectedField = selectedRecord?.factsRecord.fields.find((field) => field.field === sourceField);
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
      const response = await fetch(`/api/ms-admin/tax-reviews/phase2-schedule1a-magi?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as QueueResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || !Array.isArray(result.records)) {
        throw new Error('The MAGI review queue returned an unexpected evidence status.');
      }
      setRecords((previous) => append ? [...previous, ...result.records] : [...result.records]);
      setNextCursor(result.nextCursor);
      if (result.records.length > 0 && !append) {
        const first = result.records[0];
        setSelectedRecordKey(`${first.factsRecord.id}:${first.sourceArtifact.id}`);
        setSourceField(first.factsRecord.fields[0]?.field ?? PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS[0].field);
      }
      if (!append && result.records.length === 0) setSelectedRecordKey('');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'The MAGI review queue could not be loaded.');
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
        magiFactsRecordId: selectedRecord.factsRecord.id,
        sourceArtifactId: selectedRecord.sourceArtifact.id,
      });
      const response = await fetch(`/api/ms-admin/tax-reviews/phase2-schedule1a-magi?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as DocumentResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || typeof result.signedUrl !== 'string') {
        throw new Error('The source document response returned an unexpected evidence status.');
      }
      setSignedUrl(result.signedUrl);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'The private MAGI source could not be opened.');
    }
  }

  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRecord || !selectedField) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (selectedField.status !== 'reported') throw new Error('Unresolved or malformed saved values cannot be compared. Ask the taxpayer to resolve the input first.');
      if (!unableToReconcile && !/^\d+(?:\.0{1,2})?$/.test(observedAmount.trim())) {
        throw new Error('Enter the whole-dollar amount exactly as shown on the source page, for example 0 or 1200.00.');
      }
      const response = await fetch('/api/ms-admin/tax-reviews/phase2-schedule1a-magi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          magiFactsRecordId: selectedRecord.factsRecord.id,
          sourceArtifactId: selectedRecord.sourceArtifact.id,
          sourceField,
          observedAmountDollars: unableToReconcile ? null : observedAmount,
          unableToReconcile,
          sourcePage: Number(sourcePage),
        }),
      });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as { saved?: boolean; calculationPermitted?: boolean; verifiedFactCount?: number; review?: { outcome?: string } };
      if (result.saved !== true || result.calculationPermitted !== false || result.verifiedFactCount !== 0) {
        throw new Error('The saved comparison did not preserve its review-only status.');
      }
      setNotice(`Saved independent comparison: ${(result.review?.outcome ?? 'review recorded').replaceAll('_', ' ')}. No fact was authorized for calculation.`);
      clearObservation();
      await loadQueue();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The MAGI source comparison could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  const recordKey = (record: ReviewRecord) => `${record.factsRecord.id}:${record.sourceArtifact.id}`;
  return (
    <div className="space-y-5">
      <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
        Compare each saved whole-dollar amount with its exact linked source page. The server rechecks the file checksum and stores digests only. A match confirms transcription only; it does not decide eligibility, tax treatment, or calculation readiness. A blank or unclear source value stays unresolved and must not be entered as zero.
      </p>
      {taxYear === 2026 && <p className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">2026 Schedule 1-A is an IRS draft and is not for filing. Comparisons remain planning evidence only.</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">{notice}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-40 gap-1 text-sm">
          <span>Tax year</span>
          <select className="h-10 rounded-md border bg-background px-3" value={taxYear} onChange={(event) => {
            clearObservation();
            setRecords([]);
            setSelectedRecordKey('');
            setTaxYear(Number(event.target.value));
          }}>
            <option value={2025}>2025</option><option value={2026}>2026 draft</option>
          </select>
        </label>
        {records.length > 0 && (
          <label className="grid min-w-64 flex-1 gap-1 text-sm">
            <span>MAGI facts and source document</span>
            <select className="h-10 rounded-md border bg-background px-3" value={selectedRecordKey} onChange={(event) => { clearObservation(); setSelectedRecordKey(event.target.value); }}>
              {records.map((record) => <option key={recordKey(record)} value={recordKey(record)}>{record.sourceArtifact.documentName} · {record.factsRecord.id.slice(0, 8)}</option>)}
            </select>
          </label>
        )}
        <Button type="button" variant="outline" onClick={() => void loadQueue()} disabled={loading}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
        {nextCursor && <Button type="button" variant="outline" onClick={() => void loadQueue(nextCursor, true)} disabled={loading}>Load more</Button>}
      </div>
      {loading && records.length === 0 && <p role="status" className="text-sm text-muted-foreground">Loading Schedule 1-A MAGI source review queue…</p>}
      {!loading && records.length === 0 && <p className="text-sm text-muted-foreground">No MAGI facts with valid linked source documents are available for review in {taxYear}.</p>}

      {selectedRecord && (
        <>
          <div className="grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-2">
            <p><span className="font-medium">Tax year: </span>{selectedRecord.taxYear}{selectedRecord.taxYear === 2026 ? ' · draft' : ''}</p>
            <p><span className="font-medium">Facts row: </span>{selectedRecord.factsRecord.id.slice(0, 8)}</p>
            <p><span className="font-medium">Linked source: </span>{selectedRecord.sourceArtifact.documentName}{selectedRecord.sourceArtifact.pageLocator ? ` · ${selectedRecord.sourceArtifact.pageLocator}` : ''}</p>
            <Button type="button" variant="outline" onClick={() => void openSelectedSource()}>Open private source</Button>
          </div>
          <form onSubmit={(event) => void submitReview(event)} className="grid gap-4 rounded-md border p-4">
            <label className="grid gap-1 text-sm">
              <span>Schedule 1-A Part I field</span>
              <select className="h-10 rounded-md border bg-background px-3" value={sourceField} onChange={(event) => { clearObservation(); setSourceField(event.target.value as ReviewField); }}>
                {PHASE2_SCHEDULE1A_MAGI_INDEPENDENT_REVIEW_FIELDS.map((field) => <option key={field.field} value={field.field}>{field.label}</option>)}
              </select>
            </label>
            <div className="rounded-md border bg-muted/20 p-3 text-sm">
              <span className="font-medium">Saved amount: </span>{selectedField ? displayFieldAmount(selectedField.amountDollars, selectedField.status) : 'Unavailable'}
            </div>
            <label className="grid gap-1 text-sm">
              <span>Whole-dollar amount shown on the linked source page</span>
              <input className="h-10 rounded-md border bg-background px-3" type="text" inputMode="decimal" value={observedAmount} onChange={(event) => setObservedAmount(event.target.value)} disabled={unableToReconcile || selectedField?.status !== 'reported'} />
            </label>
            <p className="text-xs text-muted-foreground">Use 0 only when the source explicitly shows zero. If the source is blank, missing, or unclear, mark it unable to reconcile so zero does not get inferred.</p>
            <label className="grid gap-1 text-sm">
              <span>Source page</span>
              <input className="h-10 rounded-md border bg-background px-3" type="number" min="1" max="300" step="1" required value={sourcePage} onChange={(event) => setSourcePage(event.target.value)} />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={unableToReconcile} onChange={(event) => { setUnableToReconcile(event.target.checked); if (event.target.checked) setObservedAmount(''); }} />
              I could not reconcile this field to the source document
            </label>
            <Button type="submit" disabled={saving || selectedField?.status !== 'reported'}>{saving ? 'Saving comparison…' : 'Save independent comparison'}</Button>
            {fieldReviews.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium">Prior comparisons for this source field</p>
                {fieldReviews.map((review) => <p key={review.id} className="rounded-md border px-3 py-2 text-xs text-muted-foreground">{review.outcome.replaceAll('_', ' ')} · {review.reviewStatus} · page {review.sourcePage} · {new Date(review.createdAt).toLocaleString()}</p>)}
              </div>
            )}
          </form>
          {signedUrl && (
            <div className="space-y-2">
              <a className="text-sm underline" href={signedUrl} target="_blank" rel="noreferrer">Open MAGI source document in a new tab</a>
              <iframe title="Private Schedule 1-A MAGI source document" src={signedUrl} className="h-[65vh] min-h-96 w-full rounded-md border" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
