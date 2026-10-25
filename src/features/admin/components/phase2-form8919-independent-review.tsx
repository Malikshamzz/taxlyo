'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { PHASE2_FORM8919_INDEPENDENT_REVIEW_FIELDS, type Phase2Form8919IndependentReviewField } from '@/engines/tax/accuracy/phase2-form8919-review-fields';

interface ReviewEntry {
  readonly id: string;
  readonly outcome: string;
  readonly sourcePage: number | null;
  readonly createdAt: string;
  readonly reviewStatus: 'current' | 'stale' | 'superseded';
}

interface EmployerLine {
  readonly page: number;
  readonly line: number;
  readonly firmName: string;
  readonly federalIdentificationNumberLastFour: string;
  readonly reasonCode: string;
  readonly irsCorrespondenceDate: string | null;
  readonly received1099MiscOrNec: boolean;
  readonly formSs8FiledByReturnDate: boolean | null;
  readonly wagesDollars: string;
  readonly comparisons: readonly { readonly field: Phase2Form8919IndependentReviewField; readonly reviews: readonly ReviewEntry[] }[];
}

interface QueueRecord {
  readonly taxYear: number;
  readonly recipientFact: { readonly id: string; readonly recipient: 'primary' | 'spouse'; readonly employers: readonly EmployerLine[] };
  readonly sourceArtifact: { readonly id: string; readonly recipientFactId: string; readonly documentName: string; readonly pageLocator: string | null };
}

interface QueueResponse {
  readonly records?: readonly QueueRecord[];
  readonly nextCursor?: string | null;
  readonly calculationPermitted?: boolean;
  readonly verifiedFactCount?: number;
}

interface SourceResponse {
  readonly signedUrl?: string;
  readonly calculationPermitted?: boolean;
  readonly verifiedFactCount?: number;
}

function errorMessage(payload: unknown): string {
  if (payload && typeof payload === 'object') {
    const error = (payload as Record<string, unknown>).error;
    if (typeof error === 'string') return error;
    if (error && typeof error === 'object' && typeof (error as Record<string, unknown>).message === 'string') {
      return (error as Record<string, unknown>).message as string;
    }
  }
  return 'Form 8919 source review could not be completed.';
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function fieldValue(employer: EmployerLine, field: Phase2Form8919IndependentReviewField): string {
  switch (field) {
    case 'firm_name': return employer.firmName;
    case 'federal_identification_number': return `••••${employer.federalIdentificationNumberLastFour}`;
    case 'reason_code': return employer.reasonCode;
    case 'irs_correspondence_date': return employer.irsCorrespondenceDate ?? 'Blank / not applicable';
    case 'received_1099_misc_or_nec': return employer.received1099MiscOrNec ? 'Yes' : 'No';
    case 'form_ss8_filed_by_return_date': return employer.formSs8FiledByReturnDate === null ? 'Blank / not applicable' : employer.formSs8FiledByReturnDate ? 'Yes' : 'No';
    case 'wages_without_fica_withholding_cents': return employer.wagesDollars;
  }
}

function needsSelect(field: Phase2Form8919IndependentReviewField): boolean {
  return field === 'reason_code'
    || field === 'received_1099_misc_or_nec'
    || field === 'form_ss8_filed_by_return_date';
}

export function Phase2Form8919IndependentReview() {
  const [taxYear, setTaxYear] = useState<2024 | 2025 | 2026>(2025);
  const activeTaxYear = useRef<2024 | 2025 | 2026>(taxYear);
  const [records, setRecords] = useState<QueueRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState('');
  const [selectedEmployerKey, setSelectedEmployerKey] = useState('');
  const [sourceField, setSourceField] = useState<Phase2Form8919IndependentReviewField>('firm_name');
  const [observedValue, setObservedValue] = useState('');
  const [unableToReconcile, setUnableToReconcile] = useState(false);
  const [sourcePage, setSourcePage] = useState('');
  const [signedUrl, setSignedUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadQueue = useCallback(async (cursor?: string, append = false) => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ taxYear: String(taxYear) });
      if (cursor) query.set('afterId', cursor);
      const response = await fetch(`/api/ms-admin/tax-reviews/phase2-form8919?${query.toString()}`, { cache: 'no-store' });
      const payload = await readJson(response);
      if (!response.ok || !payload || typeof payload !== 'object') throw new Error(errorMessage(payload));
      const result = payload as QueueResponse;
      if (activeTaxYear.current !== taxYear) return;
      if (!Array.isArray(result.records) || result.calculationPermitted !== false || result.verifiedFactCount !== 0) {
        throw new Error('The Form 8919 review queue returned an invalid evidence status.');
      }
      if (result.records.some((record) => record.taxYear !== taxYear)) {
        throw new Error('The Form 8919 review queue returned a record for a different tax year.');
      }
      setRecords((previous) => append ? [...previous, ...result.records!] : [...result.records!]);
      setNextCursor(typeof result.nextCursor === 'string' ? result.nextCursor : null);
      if (!append) {
        const first = result.records[0];
        setSelectedKey(first ? `${first.recipientFact.id}:${first.sourceArtifact.id}` : '');
        const firstLine = first?.recipientFact.employers[0];
        setSelectedEmployerKey(firstLine ? `${firstLine.page}:${firstLine.line}` : '');
        setSignedUrl('');
      }
    } catch (cause) {
      if (activeTaxYear.current === taxYear) setError(cause instanceof Error ? cause.message : 'The Form 8919 review queue could not be loaded.');
    } finally {
      if (activeTaxYear.current === taxYear) setLoading(false);
    }
  }, [taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadQueue(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadQueue]);

  const selectedRecord = useMemo(() => records.find((record) => `${record.recipientFact.id}:${record.sourceArtifact.id}` === selectedKey) ?? null, [records, selectedKey]);
  const selectedEmployer = selectedRecord?.recipientFact.employers.find((employer) => `${employer.page}:${employer.line}` === selectedEmployerKey) ?? null;
  const selectedComparison = selectedEmployer?.comparisons.find((comparison) => comparison.field === sourceField);
  const fieldDefinition = PHASE2_FORM8919_INDEPENDENT_REVIEW_FIELDS.find((field) => field.field === sourceField);

  function clearObservation() {
    setObservedValue('');
    setUnableToReconcile(false);
    setSourcePage('');
    setSignedUrl('');
    setError('');
    setNotice('');
  }

  async function openSelectedSource() {
    if (!selectedRecord) return;
    setError('');
    setSignedUrl('');
    try {
      const query = new URLSearchParams({
        taxYear: String(selectedRecord.taxYear),
        recipientFactId: selectedRecord.recipientFact.id,
        sourceArtifactId: selectedRecord.sourceArtifact.id,
      });
      const response = await fetch(`/api/ms-admin/tax-reviews/phase2-form8919?${query.toString()}`, { cache: 'no-store' });
      const payload = await readJson(response);
      if (!response.ok || !payload || typeof payload !== 'object') throw new Error(errorMessage(payload));
      const result = payload as SourceResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || typeof result.signedUrl !== 'string') {
        throw new Error('The private source response returned an unexpected evidence status.');
      }
      setSignedUrl(result.signedUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The private Form 8919 source could not be opened.');
    }
  }

  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRecord || !selectedEmployer) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/ms-admin/tax-reviews/phase2-form8919', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear: selectedRecord.taxYear,
          recipientFactId: selectedRecord.recipientFact.id,
          sourceArtifactId: selectedRecord.sourceArtifact.id,
          employerPage: selectedEmployer.page,
          employerLine: selectedEmployer.line,
          sourceField,
          observedValue: unableToReconcile ? null : observedValue,
          unableToReconcile,
          sourcePage: sourcePage.trim() ? Number(sourcePage) : null,
        }),
      });
      const payload = await readJson(response);
      if (!response.ok || !payload || typeof payload !== 'object') throw new Error(errorMessage(payload));
      const result = payload as { saved?: boolean; calculationPermitted?: boolean; verifiedFactCount?: number; review?: { outcome?: string } };
      if (result.saved !== true || result.calculationPermitted !== false || result.verifiedFactCount !== 0) {
        throw new Error('The saved comparison did not preserve its review-only status.');
      }
      setNotice(`Saved independent comparison: ${(result.review?.outcome ?? 'review recorded').replaceAll('_', ' ')}. Worker status remains undetermined.`);
      setObservedValue('');
      setUnableToReconcile(false);
      setSourcePage('');
      await loadQueue();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Form 8919 comparison could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  const recordKey = (record: QueueRecord) => `${record.recipientFact.id}:${record.sourceArtifact.id}`;
  return (
    <div className="space-y-5">
      <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
        Compare a saved Form 8919 employer field with its linked private source. The server rechecks the stored bytes and saves only value digests; raw observations, including EIN or SSN values, are not retained. A match checks transcription only and does not determine worker status or authorize calculation. 2026 sources are early-release drafts, so 2026 findings remain provisional.
      </p>
      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">{notice}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-36 gap-1 text-sm">
          <span>Tax year</span>
          <select
            className="h-10 rounded-md border bg-background px-3"
            value={taxYear}
            onChange={(event) => {
              const nextTaxYear = Number(event.target.value);
              if (nextTaxYear !== 2024 && nextTaxYear !== 2025 && nextTaxYear !== 2026) return;
              activeTaxYear.current = nextTaxYear;
              setTaxYear(nextTaxYear);
              setRecords([]);
              setNextCursor(null);
              setSelectedKey('');
              setSelectedEmployerKey('');
              clearObservation();
            }}
          >
            <option value={2024}>2024</option>
            <option value={2025}>2025</option>
            <option value={2026}>2026 (draft)</option>
          </select>
        </label>
        {records.length > 0 && (
          <label className="grid min-w-64 flex-1 gap-1 text-sm">
            <span>{taxYear} Form 8919 and source document</span>
            <select className="h-10 rounded-md border bg-background px-3" value={selectedKey} onChange={(event) => { clearObservation(); setSelectedKey(event.target.value); const nextRecord = records.find((record) => `${record.recipientFact.id}:${record.sourceArtifact.id}` === event.target.value); const firstLine = nextRecord?.recipientFact.employers[0]; setSelectedEmployerKey(firstLine ? `${firstLine.page}:${firstLine.line}` : ''); }}>
              {records.map((record) => <option key={recordKey(record)} value={recordKey(record)}>{record.recipientFact.recipient} · {record.sourceArtifact.documentName}</option>)}
            </select>
          </label>
        )}
        <Button type="button" variant="outline" onClick={() => void loadQueue()} disabled={loading}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
        {nextCursor && <Button type="button" variant="outline" onClick={() => void loadQueue(nextCursor, true)} disabled={loading}>Load more</Button>}
      </div>
      {loading && records.length === 0 && <p role="status" className="text-sm text-muted-foreground">Loading Form 8919 source review queue…</p>}
      {!loading && records.length === 0 && <p className="text-sm text-muted-foreground">No valid filed Form 8919 source links are available for review.</p>}
      {selectedRecord && selectedEmployer && (
        <>
          <div className="grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-2">
            <p><span className="font-medium">Recipient: </span>{selectedRecord.recipientFact.recipient}</p>
            <p><span className="font-medium">Employer line: </span>page {selectedEmployer.page}, line {selectedEmployer.line}</p>
            <p><span className="font-medium">Linked source: </span>{selectedRecord.sourceArtifact.documentName}{selectedRecord.sourceArtifact.pageLocator ? ` · ${selectedRecord.sourceArtifact.pageLocator}` : ''}</p>
            <label className="grid gap-1 text-sm"><span>Employer line</span><select className="h-10 rounded-md border bg-background px-3" value={selectedEmployerKey} onChange={(event) => { clearObservation(); setSelectedEmployerKey(event.target.value); }}>
              {selectedRecord.recipientFact.employers.map((employer) => <option key={`${employer.page}:${employer.line}`} value={`${employer.page}:${employer.line}`}>Page {employer.page}, line {employer.line} · {employer.firmName}</option>)}
            </select></label>
            <Button type="button" variant="outline" onClick={() => void openSelectedSource()}>Open private source</Button>
          </div>
          <form onSubmit={(event) => void submitReview(event)} className="grid gap-4 rounded-md border p-4">
            <label className="grid gap-1 text-sm"><span>Form 8919 field</span><select className="h-10 rounded-md border bg-background px-3" value={sourceField} onChange={(event) => { clearObservation(); setSourceField(event.target.value as Phase2Form8919IndependentReviewField); }}>
              {PHASE2_FORM8919_INDEPENDENT_REVIEW_FIELDS.map((field) => <option key={field.field} value={field.field}>{field.label}</option>)}
            </select></label>
            <div className="rounded-md border bg-muted/20 p-3 text-sm"><span className="font-medium">Saved fact: </span>{fieldValue(selectedEmployer, sourceField)}</div>
            {needsSelect(sourceField) ? (
              <label className="grid gap-1 text-sm"><span>Value shown in the source document</span><select className="h-10 rounded-md border bg-background px-3" value={observedValue} onChange={(event) => setObservedValue(event.target.value)} disabled={unableToReconcile}>
                {sourceField === 'reason_code' ? <><option value="">Choose a reason code</option><option value="A">A</option><option value="C">C</option><option value="G">G</option><option value="H">H</option></> : sourceField === 'form_ss8_filed_by_return_date' ? <><option value="">Blank / not applicable</option><option value="true">Yes</option><option value="false">No</option></> : <><option value="">Choose yes or no</option><option value="true">Yes</option><option value="false">No</option></>}
              </select></label>
            ) : (
              <label className="grid gap-1 text-sm"><span>{fieldDefinition?.label} shown in the source</span><input className="h-10 rounded-md border bg-background px-3" type="text" inputMode={sourceField === 'wages_without_fica_withholding_cents' ? 'decimal' : undefined} autoComplete={sourceField === 'federal_identification_number' ? 'off' : undefined} value={observedValue} onChange={(event) => setObservedValue(event.target.value)} disabled={unableToReconcile} /></label>
            )}
            <p className="text-xs text-muted-foreground">Enter the value as printed on the linked evidence. For a blank optional field, leave the value empty. The employer identification number is compared in memory and never written to the review ledger.</p>
            <label className="grid gap-1 text-sm"><span>Source page (optional)</span><input className="h-10 rounded-md border bg-background px-3" type="number" min="1" max="300" step="1" value={sourcePage} onChange={(event) => setSourcePage(event.target.value)} /></label>
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={unableToReconcile} onChange={(event) => { setUnableToReconcile(event.target.checked); if (event.target.checked) setObservedValue(''); }} />I could not reconcile this field to the source document</label>
            <Button type="submit" disabled={saving}>{saving ? 'Saving comparison…' : 'Save independent comparison'}</Button>
            {selectedComparison && selectedComparison.reviews.length > 0 && <div className="space-y-2"><p className="text-xs font-medium">Prior comparisons for this source field</p>{selectedComparison.reviews.map((review) => <p key={review.id} className="rounded-md border px-3 py-2 text-xs text-muted-foreground">{review.outcome.replaceAll('_', ' ')} · {review.reviewStatus}{review.sourcePage === null ? '' : ` · page ${review.sourcePage}`} · {new Date(review.createdAt).toLocaleString()}</p>)}</div>}
          </form>
          {signedUrl && <div className="space-y-2"><a className="text-sm underline" href={signedUrl} target="_blank" rel="noreferrer">Open Form 8919 source document in a new tab</a><iframe title="Private Form 8919 source document" src={signedUrl} className="h-[65vh] min-h-96 w-full rounded-md border" /></div>}
        </>
      )}
    </div>
  );
}
