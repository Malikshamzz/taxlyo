'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  PHASE3_CRP_PAYMENT_TIMING_VERSION,
  type CrpPaymentTimingFacts,
  type CrpPaymentTimingInput,
} from '@/engines/tax/accuracy/phase3-crp-payment-timing-contract';

type TaxYear = 2024 | 2025 | 2026;
type Outcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
interface Source { readonly documentId: string; readonly fileName: string; readonly signedUrl: string }
interface RecordItem {
  readonly statementId: string;
  readonly statementSequence: number;
  readonly taxProfileId: string;
  readonly taxYear: TaxYear;
  readonly facts: CrpPaymentTimingFacts;
  readonly sources: readonly Source[];
  readonly reviewOutcome: string;
  readonly canReview: boolean;
}
interface QueueResponse {
  readonly taxYear: TaxYear;
  readonly records: readonly RecordItem[];
  readonly nextCursor: string | null;
  readonly suppressedRecordCount: number;
  readonly draftOnly: boolean;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

function unresolvedEvent(event: CrpPaymentTimingFacts['events'][number]): CrpPaymentTimingInput['events'][number] {
  const source = ({ documentId, pageStart, pageEnd }: { documentId: string; pageStart: number; pageEnd: number }) => ({ documentId, pageStart, pageEnd });
  return {
    eventId: event.eventId,
    sourceKind: event.sourceKind,
    sourceRecordId: event.sourceRecordId,
    recipient: 'unresolved',
    dateReceived: { status: 'unresolved', value: null },
    amount: { status: 'unresolved', amountCents: null },
    benefitStatusAtReceipt: 'unresolved',
    paymentSource: source(event.paymentSource),
    benefitStatusSource: event.benefitStatusSource ? source(event.benefitStatusSource) : null,
  };
}

export function createCrpPaymentTimingObservationTemplate(facts: CrpPaymentTimingFacts): CrpPaymentTimingInput {
  const source = ({ documentId, pageStart, pageEnd }: { documentId: string; pageStart: number; pageEnd: number }) => ({ documentId, pageStart, pageEnd });
  return {
    schemaVersion: PHASE3_CRP_PAYMENT_TIMING_VERSION,
    taxYear: facts.taxYear,
    coverageStatus: 'unresolved',
    coverageSource: source(facts.coverageSource),
    events: facts.events.map(unresolvedEvent),
  };
}

function initialDraft(facts: CrpPaymentTimingFacts): string {
  return JSON.stringify(createCrpPaymentTimingObservationTemplate(facts), null, 2);
}

export function Phase3CrpPaymentTimingReview() {
  const [taxYear, setTaxYear] = useState<TaxYear>(2025);
  const [queue, setQueue] = useState<QueueResponse | null>(null);
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [outcome, setOutcome] = useState<Outcome>('reviewer_unable_to_reconcile');
  const [observedJson, setObservedJson] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const selected = records.find((record) => record.statementId === selectedId) ?? records[0];

  const loadQueue = useCallback(async (year: TaxYear, cursor: string | null, append: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({ taxYear: String(year) });
      if (cursor) query.set('afterProfileId', cursor);
      const response = await fetch(`/api/ms-admin/tax-reviews/phase3-crp-payment-timing?${query}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as QueueResponse | { error?: string } | null;
      if (!response.ok || !payload || !('records' in payload) || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) {
        throw new Error(payload && 'error' in payload && payload.error || 'The CRP payment timing review queue could not be loaded.');
      }
      setQueue(payload);
      setRecords((current) => append ? [...current, ...payload.records] : [...payload.records]);
      setNextCursor(payload.nextCursor);
      setSelectedId((current) => append ? current : payload.records[0]?.statementId ?? '');
      if (!append) setObservedJson(payload.records[0] ? initialDraft(payload.records[0].facts) : '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The CRP payment timing review queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => { void loadQueue(taxYear, null, false); }, 0); return () => window.clearTimeout(timer); }, [taxYear, loadQueue]);

  function selectRecord(record: RecordItem) {
    setSelectedId(record.statementId);
    setOutcome('reviewer_unable_to_reconcile');
    setObservedJson(initialDraft(record.facts));
    setNotice(null);
  }

  async function submit() {
    if (!selected) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      let observedFacts: CrpPaymentTimingInput | undefined;
      if (outcome !== 'reviewer_unable_to_reconcile') {
        observedFacts = JSON.parse(observedJson) as CrpPaymentTimingInput;
      }
      const response = await fetch('/api/ms-admin/tax-reviews/phase3-crp-payment-timing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statementId: selected.statementId, outcome, ...(observedFacts ? { observedFacts } : {}) }),
      });
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || 'The CRP payment timing review could not be recorded.');
      setNotice('Independent CRP payment timing review appended. This does not release a Schedule SE line amount.');
      await loadQueue(taxYear, null, false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The CRP payment timing review could not be recorded.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground shadow-sm" aria-label="CRP payment timing independent review">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">CRP payment timing independent review</h2>
        <p className="text-sm text-muted-foreground">Review each payment date, recipient allocation, amount, and Social Security retirement or disability status against the linked source pages. The template starts unresolved and does not copy the owner’s tax facts.</p>
        <p className="text-xs text-muted-foreground">A match confirms transcription only. CRP event totals still need cross-form reconciliation before Schedule SE line 1b can be determined.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1"><Label htmlFor="crp-review-year">Tax year</Label><select id="crp-review-year" className="h-10 rounded-md border bg-background px-3 text-sm" value={taxYear} onChange={(event) => setTaxYear(Number(event.target.value) as TaxYear)}><option value={2024}>2024</option><option value={2025}>2025</option><option value={2026}>2026 · draft only</option></select></div>
        <Button type="button" variant="outline" onClick={() => { void loadQueue(taxYear, null, false); }} disabled={loading}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
        {nextCursor && <Button type="button" variant="outline" onClick={() => { void loadQueue(taxYear, nextCursor, true); }} disabled={loading}>Load next page</Button>}
        {queue?.draftOnly && <span className="text-xs text-amber-800">2026 IRS draft · not for filing</span>}
      </div>
      {queue && <p className="text-xs text-muted-foreground">Current records {records.length} · suppressed from this reviewer {queue.suppressedRecordCount}. Queue results are source-transcription evidence only.</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-green-600/30 bg-green-600/5 p-2 text-sm">{notice}</p>}
      {records.length === 0 ? <p className="rounded-md border p-3 text-sm text-muted-foreground">No reviewable CRP payment timing statements were returned for this year.</p> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,2fr)]">
          <nav aria-label="CRP payment timing records" className="space-y-2">
            {records.map((record) => <button key={record.statementId} type="button" onClick={() => selectRecord(record)} className={`w-full rounded-md border p-3 text-left text-sm ${selected?.statementId === record.statementId ? 'border-primary bg-primary/5' : 'bg-background'}`}>
              <span className="block font-medium">Profile {record.taxProfileId.slice(0, 8)} · revision {record.statementSequence}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{record.facts.coverageStatus} · {record.facts.events.length} event(s) · {record.reviewOutcome}</span>
            </button>)}
          </nav>
          {selected && <div className="space-y-3 rounded-md border p-3">
            <div>
              <h3 className="font-medium">Tax year {selected.taxYear} · statement revision {selected.statementSequence}</h3>
              <p className="mt-1 text-xs text-muted-foreground">The editor keeps event identifiers and source page locations for binding. Transcribe the remaining facts from the linked documents; do not copy the owner’s amounts, dates, recipient, or benefit status.</p>
            </div>
            <div className="flex flex-wrap gap-2">{selected.sources.map((source) => <a key={source.documentId} className="inline-flex min-h-9 items-center rounded-md border px-3 text-sm underline" href={source.signedUrl} target="_blank" rel="noreferrer">Open {source.fileName}</a>)}</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="crp-review-outcome">Comparison outcome</Label><select id="crp-review-outcome" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={outcome} onChange={(event) => setOutcome(event.target.value as Outcome)}><option value="reviewer_unable_to_reconcile">Unable to reconcile</option><option value="reviewer_matches_source">Matches source</option><option value="reviewer_conflicts_with_source">Conflicts with source</option></select></div>
              <p className="self-end text-xs text-muted-foreground">Matches and conflicts require a full independent transcription. A match remains a source comparison only.</p>
            </div>
            {outcome !== 'reviewer_unable_to_reconcile' && <div className="space-y-1"><Label htmlFor="crp-observed-facts">Independent CRP evidence transcription JSON</Label><textarea id="crp-observed-facts" className="min-h-80 w-full rounded-md border bg-background p-3 font-mono text-xs" value={observedJson} onChange={(event) => setObservedJson(event.target.value)} spellCheck={false} /></div>}
            <Button type="button" onClick={() => { void submit(); }} disabled={saving || (outcome === 'reviewer_matches_source' && !selected.canReview)}>{saving ? 'Saving…' : 'Record independent review'}</Button>
            {outcome === 'reviewer_matches_source' && !selected.canReview && <p role="note" className="text-xs text-amber-800">The owner record has unresolved event facts or source coverage. Record a conflict or unable-to-reconcile outcome until it is complete.</p>}
          </div>}
        </div>
      )}
    </section>
  );
}
