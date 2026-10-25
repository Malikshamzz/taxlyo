'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import type { ScheduleSEReportedFacts, ScheduleSETaxYear } from '@/engines/tax/accuracy/phase3-schedule-se-reported-facts-contract';

type Outcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
interface Source { readonly documentId: string; readonly fileName: string; readonly signedUrl: string }
interface RecordItem {
  readonly statementId: string;
  readonly statementSequence: number;
  readonly taxProfileId: string;
  readonly taxYear: ScheduleSETaxYear;
  readonly recipient: 'primary' | 'spouse' | 'unresolved';
  readonly facts: ScheduleSEReportedFacts;
  readonly factsSha256: string;
  readonly sourcePageStart: number;
  readonly sourcePageEnd: number;
  readonly source: Source;
  readonly reviewOutcome: string;
  readonly canReview: boolean;
}
interface QueueResponse {
  readonly taxYear: ScheduleSETaxYear;
  readonly records: readonly RecordItem[];
  readonly nextCursor: string | null;
  readonly suppressedRecordCount: number;
  readonly draftOnly: boolean;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

function unresolvedObservation(facts: ScheduleSEReportedFacts): ScheduleSEReportedFacts {
  return {
    schemaVersion: 'schedule-se-reported-facts-v1',
    taxYear: facts.taxYear,
    recipient: facts.recipient,
    form4361Exception: 'unresolved',
    farmOptionalMethod: 'unresolved',
    nonfarmOptionalMethod: 'unresolved',
    reportedLineAmounts: Object.fromEntries(Object.keys(facts.reportedLineAmounts).map((line) => [line, {
      status: 'unresolved',
      amountDollars: null,
    }])),
  };
}

function className() {
  return 'h-10 rounded-md border bg-background px-3 text-sm';
}

export function Phase3ScheduleSEIndependentReview() {
  const [taxYear, setTaxYear] = useState<ScheduleSETaxYear>(2025);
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

  const loadQueue = useCallback(async (year: ScheduleSETaxYear, cursor: string | null, append: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({ taxYear: String(year) });
      if (cursor) query.set('afterProfileId', cursor);
      const response = await fetch(`/api/ms-admin/tax-reviews/phase3-schedule-se?${query}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as QueueResponse | { error?: string } | null;
      if (!response.ok || !payload || !('records' in payload) || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) {
        throw new Error(payload && 'error' in payload && payload.error || 'The Schedule SE review queue could not be loaded.');
      }
      setQueue(payload);
      setRecords((current) => append ? [...current, ...payload.records] : [...payload.records]);
      setNextCursor(payload.nextCursor);
      if (!append) {
        setSelectedId(payload.records[0]?.statementId ?? '');
        setOutcome('reviewer_unable_to_reconcile');
        setObservedJson(payload.records[0] ? JSON.stringify(unresolvedObservation(payload.records[0].facts), null, 2) : '');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Schedule SE review queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => { void loadQueue(taxYear, null, false); }, 0); return () => window.clearTimeout(timer); }, [taxYear, loadQueue]);

  function selectRecord(record: RecordItem) {
    setSelectedId(record.statementId);
    setOutcome('reviewer_unable_to_reconcile');
    setObservedJson(JSON.stringify(unresolvedObservation(record.facts), null, 2));
    setNotice(null);
  }

  async function submit() {
    if (!selected) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      let observedFacts: ScheduleSEReportedFacts | undefined;
      if (outcome !== 'reviewer_unable_to_reconcile') observedFacts = JSON.parse(observedJson) as ScheduleSEReportedFacts;
      const response = await fetch('/api/ms-admin/tax-reviews/phase3-schedule-se', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statementId: selected.statementId, outcome, ...(observedFacts ? { observedFacts } : {}) }),
      });
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || 'The Schedule SE source comparison could not be recorded.');
      setNotice('Independent Schedule SE transcription was appended. It does not validate eligibility or calculate self-employment tax.');
      await loadQueue(taxYear, null, false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Schedule SE source comparison could not be recorded.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4" aria-label="Schedule SE reported-facts independent review">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Transcribe every amount-line status, recipient, Form 4361 checkbox, and farm/nonfarm optional-method selection from the linked filed Schedule SE. The editor starts unresolved and does not copy the owner’s facts.</p>
        <p className="text-xs text-muted-foreground">A match confirms transcription only. It does not determine farm or nonfarm method eligibility, CRP taxability, payment-period attribution, or Schedule SE tax.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1"><Label htmlFor="schedule-se-review-year">Tax year</Label><select id="schedule-se-review-year" className={className()} value={taxYear} onChange={(event) => setTaxYear(Number(event.target.value) as ScheduleSETaxYear)}><option value={2024}>2024</option><option value={2025}>2025</option><option value={2026}>2026 · draft only</option></select></div>
        <Button type="button" variant="outline" onClick={() => { void loadQueue(taxYear, null, false); }} disabled={loading}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
        {nextCursor && <Button type="button" variant="outline" onClick={() => { void loadQueue(taxYear, nextCursor, true); }} disabled={loading}>Load next page</Button>}
        {queue?.draftOnly && <span className="text-xs text-amber-800">2026 IRS draft · not for filing</span>}
      </div>
      {queue && <p className="text-xs text-muted-foreground">Current records {records.length} · suppressed from this reviewer {queue.suppressedRecordCount}. Source comparisons remain review-only.</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-green-600/30 bg-green-600/5 p-2 text-sm">{notice}</p>}
      {records.length === 0 ? <p className="rounded-md border p-3 text-sm text-muted-foreground">No reviewable Schedule SE statements were returned for this tax year.</p> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,2fr)]">
          <nav aria-label="Schedule SE records" className="space-y-2">
            {records.map((record) => <button key={record.statementId} type="button" onClick={() => selectRecord(record)} className={`w-full rounded-md border p-3 text-left text-sm ${selected?.statementId === record.statementId ? 'border-primary bg-primary/5' : 'bg-background'}`}>
              <span className="block font-medium">Profile {record.taxProfileId.slice(0, 8)} · {record.recipient} · revision {record.statementSequence}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{record.reviewOutcome}</span>
            </button>)}
          </nav>
          {selected && <div className="space-y-3 rounded-md border p-3">
            <div>
              <h3 className="font-medium">Tax year {selected.taxYear} · {selected.recipient} · revision {selected.statementSequence}</h3>
              <p className="mt-1 text-xs text-muted-foreground">Source pages {selected.sourcePageStart}–{selected.sourcePageEnd}. Enter a complete independent transcription for a match or conflict. Do not paste the owner’s stored facts.</p>
            </div>
            <a className="inline-flex min-h-9 items-center rounded-md border px-3 text-sm underline" href={selected.source.signedUrl} target="_blank" rel="noreferrer">Open {selected.source.fileName}</a>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="schedule-se-review-outcome">Comparison outcome</Label><select id="schedule-se-review-outcome" className={className()} value={outcome} onChange={(event) => setOutcome(event.target.value as Outcome)}><option value="reviewer_unable_to_reconcile">Unable to reconcile</option><option value="reviewer_matches_source">Matches source</option><option value="reviewer_conflicts_with_source">Conflicts with source</option></select></div>
              <p className="self-end text-xs text-muted-foreground">The database stores only comparison digests. Raw reviewer observations are not retained.</p>
            </div>
            {outcome !== 'reviewer_unable_to_reconcile' && <div className="space-y-1"><Label htmlFor="schedule-se-observed-facts">Independent Schedule SE transcription JSON</Label><textarea id="schedule-se-observed-facts" className="min-h-80 w-full rounded-md border bg-background p-3 font-mono text-xs" value={observedJson} onChange={(event) => setObservedJson(event.target.value)} spellCheck={false} /></div>}
            <Button type="button" onClick={() => { void submit(); }} disabled={saving || (outcome === 'reviewer_matches_source' && !selected.canReview)}>{saving ? 'Saving…' : 'Record independent review'}</Button>
            {outcome === 'reviewer_matches_source' && !selected.canReview && <p role="note" className="text-xs text-amber-800">Every amount and reported election fact must be explicit before a source match can be recorded.</p>}
          </div>}
        </div>
      )}
    </section>
  );
}
