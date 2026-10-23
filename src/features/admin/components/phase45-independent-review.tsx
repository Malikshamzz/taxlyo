'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type {
  Phase45ReviewFieldKind,
  Phase45SourceTable,
} from '@/engines/tax/accuracy/phase45-independent-review-contract';

type ReviewOutcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
type ReviewStatus = 'current' | 'stale' | 'superseded';

interface ReviewRecord {
  readonly taxYear: number;
  readonly record: {
    readonly table: Phase45SourceTable;
    readonly id: string;
    readonly fields: readonly {
      readonly field: string;
      readonly label: string;
      readonly kind: Phase45ReviewFieldKind;
      readonly value: string | number | boolean | null;
      readonly nullable: boolean;
      readonly unit?: 'months';
      readonly options?: readonly string[];
    }[];
  };
  readonly sourceArtifact: {
    readonly id: string;
    readonly sourceRecordTable: Phase45SourceTable;
    readonly sourceRecordId: string;
    readonly documentName: string;
    readonly pageLocator: string | null;
  };
  readonly reviews: readonly {
    readonly id: string;
    readonly sourceField: string;
    readonly outcome: ReviewOutcome;
    readonly sourcePage: number | null;
    readonly createdAt: string;
    readonly reviewStatus: ReviewStatus;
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
  return 'The Phase 3/4/5 source comparison could not be completed.';
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function displayValue(field: ReviewRecord['record']['fields'][number] | undefined): string {
  if (!field) return 'Field value unavailable';
  if (field.value === null) return 'Not provided';
  if (field.kind === 'boolean') return field.value === true ? 'Yes' : field.value === false ? 'No' : 'Malformed value';
  if (field.kind === 'cents') {
    const amount = Number(field.value);
    return Number.isFinite(amount)
      ? `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : 'Malformed amount';
  }
  if (field.kind === 'integer') return `${field.value}${field.unit ? ` ${field.unit}` : ''}`;
  return String(field.value);
}

function tableLabel(table: string): string {
  return table.replace(/^tax_/, '').replaceAll('_', ' ');
}

export function Phase45IndependentReview() {
  const [records, setRecords] = useState<ReviewRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [taxYear, setTaxYear] = useState(2025);
  const [selectedRecordKey, setSelectedRecordKey] = useState('');
  const [sourceField, setSourceField] = useState('');
  const [observedValue, setObservedValue] = useState('');
  const [unableToReconcile, setUnableToReconcile] = useState(false);
  const [sourcePage, setSourcePage] = useState('');
  const [signedUrl, setSignedUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedRecord = records.find((record) =>
    `${record.record.table}:${record.record.id}:${record.sourceArtifact.id}` === selectedRecordKey);
  const selectedField = selectedRecord?.record.fields.find((field) => field.field === sourceField);
  const fieldReviews = selectedRecord?.reviews.filter((review) => review.sourceField === sourceField) ?? [];

  function clearObservation() {
    setObservedValue('');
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
      const response = await fetch(`/api/ms-admin/tax-reviews/phase45-facts?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as QueueResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || !Array.isArray(result.records)) {
        throw new Error('The Phase 3/4/5 review queue returned an unexpected evidence status.');
      }
      setRecords((previous) => append ? [...previous, ...result.records] : [...result.records]);
      setNextCursor(result.nextCursor);
      if (result.records.length > 0 && !append) {
        const first = result.records[0];
        setSelectedRecordKey(`${first.record.table}:${first.record.id}:${first.sourceArtifact.id}`);
        setSourceField(first.record.fields[0]?.field ?? '');
      }
      if (!append && result.records.length === 0) {
        setSelectedRecordKey('');
        setSourceField('');
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'The Phase 3/4/5 review queue could not be loaded.');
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
        sourceRecordTable: selectedRecord.record.table,
        sourceRecordId: selectedRecord.record.id,
        sourceArtifactId: selectedRecord.sourceArtifact.id,
      });
      const response = await fetch(`/api/ms-admin/tax-reviews/phase45-facts?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as DocumentResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || typeof result.signedUrl !== 'string') {
        throw new Error('The source document response returned an unexpected evidence status.');
      }
      setSignedUrl(result.signedUrl);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'The private Phase 3/4/5 source could not be opened.');
    }
  }

  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRecord || !selectedField) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const raw = observedValue;
      if (!unableToReconcile && raw === '') throw new Error('Enter the source value or choose not provided.');
      if (!unableToReconcile && selectedField.kind === 'cents' && !/^\d+(?:\.\d{1,2})?$/.test(raw.trim())) {
        throw new Error('Enter the non-negative dollar amount shown in the source, with no more than two decimal places.');
      }
      if (!unableToReconcile && selectedField.kind === 'integer' && !/^\d+$/.test(raw.trim())) {
        throw new Error('Enter a non-negative whole-number value shown in the source.');
      }
      if (!unableToReconcile && selectedField.kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        throw new Error('Enter a complete date shown in the source.');
      }
      const sourceObservation: string | boolean | null = unableToReconcile
        ? null
        : raw === '__null__'
          ? null
          : selectedField.kind === 'boolean'
            ? raw === 'true'
            : raw;
      if (!unableToReconcile && raw === '__null__' && !selectedField.nullable) {
        throw new Error('This field does not allow a missing source value.');
      }
      const response = await fetch('/api/ms-admin/tax-reviews/phase45-facts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          sourceRecordTable: selectedRecord.record.table,
          sourceRecordId: selectedRecord.record.id,
          sourceArtifactId: selectedRecord.sourceArtifact.id,
          sourceField,
          observedValue: sourceObservation,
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
      const savedNotice = `Saved independent comparison: ${(result.review?.outcome ?? 'review recorded').replaceAll('_', ' ')}. No tax fact was verified for calculation.`;
      clearObservation();
      await loadQueue();
      setNotice(savedNotice);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The Phase 3/4/5 comparison could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  const recordKey = (record: ReviewRecord) => `${record.record.table}:${record.record.id}:${record.sourceArtifact.id}`;
  const renderObservedInput = () => {
    if (!selectedField) return null;
    if (selectedField.kind === 'boolean' || selectedField.kind === 'choice') {
      return (
        <label className="grid gap-1 text-sm">
          <span>Value shown in the source document</span>
          <select className="h-10 rounded-md border bg-background px-3" value={observedValue} onChange={(event) => setObservedValue(event.target.value)} disabled={unableToReconcile}>
            <option value="">Choose a source value…</option>
            {selectedField.kind === 'boolean'
              ? <><option value="true">Yes</option><option value="false">No</option></>
              : selectedField.options?.map((option) => <option key={option} value={option}>{option.replaceAll('_', ' ')}</option>)}
            {selectedField.nullable && <option value="__null__">Not provided on source</option>}
          </select>
        </label>
      );
    }
    const inputType = selectedField.kind === 'date' ? 'date' : 'text';
    return (
      <label className="grid gap-1 text-sm">
        <span>
          {selectedField.kind === 'cents' ? 'Amount shown in the source (dollars)' :
            selectedField.kind === 'integer' ? `Whole number shown in the source${selectedField.unit ? ` (${selectedField.unit})` : ''}` :
              selectedField.kind === 'date' ? 'Date shown in the source' : 'Text shown in the source'}
        </span>
        <input
          className="h-10 rounded-md border bg-background px-3"
          type={inputType}
          inputMode={selectedField.kind === 'cents' ? 'decimal' : selectedField.kind === 'integer' ? 'numeric' : undefined}
          value={observedValue === '__null__' ? '' : observedValue}
          onChange={(event) => setObservedValue(event.target.value)}
          disabled={unableToReconcile || observedValue === '__null__'}
        />
        {selectedField.nullable && (
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={observedValue === '__null__'} onChange={(event) => setObservedValue(event.target.checked ? '__null__' : '')} disabled={unableToReconcile} />
            Not provided on source
          </span>
        )}
      </label>
    );
  };

  return (
    <div className="space-y-5">
      <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
        Compare the reported business recipient and saved Schedule 1 or Schedule A fields with their exact linked private sources. The server rechecks each stored file checksum, and the append-only ledger stores digests instead of observations. A match does not establish legal business ownership or tax attribution, eligibility, tax treatment, carryovers, worksheet limits, source completeness, or return-line reconciliation; calculations stay disabled.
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
            <span>Phase 3/4/5 record and linked source</span>
            <select className="h-10 rounded-md border bg-background px-3" value={selectedRecordKey} onChange={(event) => { clearObservation(); const selected = records.find((record) => recordKey(record) === event.target.value); setSelectedRecordKey(event.target.value); setSourceField(selected?.record.fields[0]?.field ?? ''); }}>
              {records.map((record) => <option key={recordKey(record)} value={recordKey(record)}>{record.sourceArtifact.documentName} · {tableLabel(record.record.table)} · {record.record.id.slice(0, 8)} · {record.sourceArtifact.pageLocator ?? 'linked source'}</option>)}
            </select>
          </label>
        )}
        <Button type="button" variant="outline" onClick={() => void loadQueue()} disabled={loading}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
        {nextCursor && <Button type="button" variant="outline" onClick={() => void loadQueue(nextCursor, true)} disabled={loading}>Load more</Button>}
      </div>
      {loading && records.length === 0 && <p role="status" className="text-sm text-muted-foreground">Loading Phase 3/4/5 source review queue…</p>}
      {!loading && records.length === 0 && <p className="text-sm text-muted-foreground">No Phase 3/4/5 fact rows with valid linked source documents are available for review in {taxYear}.</p>}

      {selectedRecord && (
        <>
          <div className="grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-2">
            <p><span className="font-medium">Fact table: </span>{tableLabel(selectedRecord.record.table)}</p>
            <p><span className="font-medium">Fact record: </span>{selectedRecord.record.id}</p>
            <p><span className="font-medium">Linked source: </span>{selectedRecord.sourceArtifact.documentName}{selectedRecord.sourceArtifact.pageLocator ? ` · ${selectedRecord.sourceArtifact.pageLocator}` : ''}</p>
            <Button type="button" variant="outline" onClick={() => void openSelectedSource()}>Verify and open private source</Button>
            {signedUrl && <a className="text-sm underline underline-offset-4" href={signedUrl} target="_blank" rel="noreferrer">Open source document (link expires in 5 minutes)</a>}
          </div>
          <form onSubmit={(event) => void submitReview(event)} className="grid gap-4 rounded-md border p-4">
            <label className="grid gap-1 text-sm">
              <span>Schedule C, Schedule 1, or Schedule A source field</span>
              <select className="h-10 rounded-md border bg-background px-3" value={sourceField} onChange={(event) => { clearObservation(); setSourceField(event.target.value); }}>
                {(selectedRecord.record.fields ?? []).map((field) => <option key={field.field} value={field.field}>{field.label}</option>)}
              </select>
            </label>
            <div className="rounded-md border bg-muted/20 p-3 text-sm">
              <span className="font-medium">Saved value: </span>{displayValue(selectedField)}
            </div>
            {renderObservedInput()}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={unableToReconcile} onChange={(event) => setUnableToReconcile(event.target.checked)} />
              I could not reconcile this field to the selected source
            </label>
            <p className="text-xs text-muted-foreground">Record only the value visible in the selected source. This review does not decide whether a deduction or adjustment is legally allowed.</p>
            <label className="grid gap-1 text-sm">
              <span>Source page (optional)</span>
              <input className="h-10 rounded-md border bg-background px-3" type="number" min="1" max="300" step="1" value={sourcePage} onChange={(event) => setSourcePage(event.target.value)} />
            </label>
            <Button type="submit" disabled={saving || loading}>{saving ? 'Saving comparison…' : 'Save append-only comparison'}</Button>
          </form>
          <div className="rounded-md border p-4">
            <h4 className="text-sm font-medium">Comparison history for this field</h4>
            {fieldReviews.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No comparison has been recorded for this field and source.</p>
            ) : (
              <ul className="mt-2 space-y-2 text-sm">
                {fieldReviews.map((review) => (
                  <li key={review.id} className="flex flex-wrap justify-between gap-2 border-t pt-2">
                    <span>{review.outcome.replaceAll('_', ' ')}{review.sourcePage ? ` · page ${review.sourcePage}` : ''}</span>
                    <span className="text-muted-foreground">{review.reviewStatus} · {new Date(review.createdAt).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}
