'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  scheduleSEOptionalMethodHistoryFactsComplete,
  SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR,
  type OptionalMethodTargetTaxYear,
  type ScheduleSEOptionalMethodHistoryFacts,
} from '@/engines/tax/accuracy/phase3-schedule-se-optional-method-history-contract';

type Outcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
interface Source { readonly documentId: string; readonly fileName: string; readonly signedUrl: string }
interface RecordItem {
  readonly statementId: string;
  readonly statementSequence: number;
  readonly taxProfileId: string;
  readonly taxYear: OptionalMethodTargetTaxYear;
  readonly historyTaxYear: number;
  readonly recipient: 'primary' | 'spouse' | 'unresolved';
  readonly facts: ScheduleSEOptionalMethodHistoryFacts;
  readonly factsSha256: string;
  readonly sourcePageStart: number;
  readonly sourcePageEnd: number;
  readonly source: Source;
  readonly reviewOutcome: string;
  readonly canReview: boolean;
}
interface QueueResponse {
  readonly taxYear: OptionalMethodTargetTaxYear;
  readonly records: readonly RecordItem[];
  readonly nextCursor: number | null;
  readonly suppressedRecordCount: number;
  readonly draftOnly: boolean;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

function unresolvedObservation(facts: ScheduleSEOptionalMethodHistoryFacts): ScheduleSEOptionalMethodHistoryFacts {
  return {
    schemaVersion: 'schedule-se-optional-method-history-v2',
    taxYear: facts.taxYear,
    recipient: 'unresolved',
    historyTaxYear: facts.historyTaxYear,
    historyCoverageStartTaxYear: SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR,
    formAuthorityId: facts.formAuthorityId,
    formAuthoritySha256: facts.formAuthoritySha256,
    scheduleSEFiled: 'unresolved',
    sourceCoverage: 'unresolved',
    scheduleSESection: 'unresolved',
    actualNetEarningsLine: 'unresolved',
    actualNetEarningsDollars: null,
    line2Status: 'unresolved',
  };
}

function className() { return 'h-10 rounded-md border bg-background px-3 text-sm'; }

export function Phase3ScheduleSEOptionalMethodHistoryReview() {
  const [taxYear, setTaxYear] = useState<OptionalMethodTargetTaxYear>(2025);
  const [queue, setQueue] = useState<QueueResponse | null>(null);
  const [records, setRecords] = useState<RecordItem[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [outcome, setOutcome] = useState<Outcome>('reviewer_unable_to_reconcile');
  const [observedJson, setObservedJson] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const selected = records.find((record) => record.statementId === selectedId) ?? records[0];

  const loadQueue = useCallback(async (year: OptionalMethodTargetTaxYear, cursor: number | null, append: boolean) => {
    setLoading(true); setError(null);
    try {
      const query = new URLSearchParams({ taxYear: String(year) });
      if (cursor !== null) query.set('afterSequence', String(cursor));
      const response = await fetch(`/api/ms-admin/tax-reviews/phase3-schedule-se-history?${query}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as QueueResponse | { error?: string } | null;
      if (!response.ok || !payload || !('records' in payload) || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) {
        throw new Error(payload && 'error' in payload && payload.error || 'The optional-method history review queue could not be loaded.');
      }
      setQueue(payload); setRecords((current) => append ? [...current, ...payload.records] : [...payload.records]); setNextCursor(payload.nextCursor);
      if (!append) {
        setSelectedId(payload.records[0]?.statementId ?? ''); setOutcome('reviewer_unable_to_reconcile');
        setObservedJson(payload.records[0] ? JSON.stringify(unresolvedObservation(payload.records[0].facts), null, 2) : '');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The optional-method history review queue could not be loaded.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => { void loadQueue(taxYear, null, false); }, 0); return () => window.clearTimeout(timer); }, [taxYear, loadQueue]);

  function selectRecord(record: RecordItem) {
    setSelectedId(record.statementId); setOutcome('reviewer_unable_to_reconcile');
    setObservedJson(JSON.stringify(unresolvedObservation(record.facts), null, 2)); setNotice(null);
  }

  async function submit() {
    if (!selected) return;
    setSaving(true); setError(null); setNotice(null);
    try {
      const observedFacts = outcome === 'reviewer_unable_to_reconcile' ? undefined : JSON.parse(observedJson) as ScheduleSEOptionalMethodHistoryFacts;
      const response = await fetch('/api/ms-admin/tax-reviews/phase3-schedule-se-history', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statementId: selected.statementId, outcome, ...(observedFacts ? { observedFacts } : {}) }),
      });
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || 'The Schedule SE history review could not be recorded.');
      setNotice('Independent history transcription was appended. It does not determine optional-method eligibility or authorize calculation.');
      await loadQueue(taxYear, null, false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The Schedule SE history review could not be recorded.'); }
    finally { setSaving(false); }
  }

  const observedCanReview = (() => {
    if (outcome === 'reviewer_unable_to_reconcile') return true;
    try { return scheduleSEOptionalMethodHistoryFactsComplete(JSON.parse(observedJson)); } catch { return false; }
  })();

  return (
    <section className="space-y-4" aria-label="Schedule SE optional-method history independent review">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Independently transcribe actual earnings from line 4 or 4a and whether line 2 was skipped. Older forms have separate short and long schedules; the taxpayer’s annual form determines which amount line applies. For a claim that Schedule SE was not filed, review the complete filed return.</p>
        <p className="text-xs text-muted-foreground">The retained ledger covers 1990 onward and can establish independently matched uses only within that period. The IRS five-use limit is lifetime, so pre-1990 history remains unresolved. A source match verifies transcription only; it does not certify history completeness, determine eligibility, or enable calculation.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1"><Label htmlFor="se-history-review-year">Target tax year</Label><select id="se-history-review-year" className={className()} value={taxYear} onChange={(event) => setTaxYear(Number(event.target.value) as OptionalMethodTargetTaxYear)}><option value={2024}>2024</option><option value={2025}>2025</option><option value={2026}>2026 · draft only</option></select></div>
        <Button type="button" variant="outline" onClick={() => { void loadQueue(taxYear, null, false); }} disabled={loading}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
        {nextCursor !== null && <Button type="button" variant="outline" onClick={() => { void loadQueue(taxYear, nextCursor, true); }} disabled={loading}>Load next page</Button>}
        {queue?.draftOnly && <span className="text-xs text-amber-800">2026 IRS draft · not for filing</span>}
      </div>
      {queue && <p className="text-xs text-muted-foreground">Current history rows {records.length} · suppressed from this reviewer {queue.suppressedRecordCount}.</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-green-600/30 bg-green-600/5 p-2 text-sm">{notice}</p>}
      {records.length === 0 ? <p className="rounded-md border p-3 text-sm text-muted-foreground">No Schedule SE history records were returned for this target year.</p> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,2fr)]">
          <nav aria-label="Schedule SE history records" className="space-y-2">
            {records.map((record) => <button key={record.statementId} type="button" onClick={() => selectRecord(record)} className={`w-full rounded-md border p-3 text-left text-sm ${selected?.statementId === record.statementId ? 'border-primary bg-primary/5' : 'bg-background'}`}>
              <span className="block font-medium">Profile {record.taxProfileId.slice(0, 8)} · {record.recipient} · {record.historyTaxYear}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{record.reviewOutcome} · revision {record.statementSequence}</span>
            </button>)}
          </nav>
          {selected && <div className="space-y-3 rounded-md border p-3">
            <div>
              <h3 className="font-medium">Target year {selected.taxYear} · {selected.recipient} · history year {selected.historyTaxYear}</h3>
              <p className="mt-1 text-xs text-muted-foreground">Source pages {selected.sourcePageStart}–{selected.sourcePageEnd}. Independently transcribe every relevant line for a match or conflict. No-Schedule-SE claims require the complete return source.</p>
            </div>
            <a className="inline-flex min-h-9 items-center rounded-md border px-3 text-sm underline" href={selected.source.signedUrl} target="_blank" rel="noreferrer">Open {selected.source.fileName}</a>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="se-history-review-outcome">Comparison outcome</Label><select id="se-history-review-outcome" className={className()} value={outcome} onChange={(event) => setOutcome(event.target.value as Outcome)}><option value="reviewer_unable_to_reconcile">Unable to reconcile</option><option value="reviewer_matches_source">Matches source</option><option value="reviewer_conflicts_with_source">Conflicts with source</option></select></div>
              <p className="self-end text-xs text-muted-foreground">Only comparison digests are stored; raw reviewer observations are not retained.</p>
            </div>
            {outcome !== 'reviewer_unable_to_reconcile' && <div className="space-y-1"><Label htmlFor="se-history-observed-facts">Independent history transcription JSON</Label><textarea id="se-history-observed-facts" className="min-h-80 w-full rounded-md border bg-background p-3 font-mono text-xs" value={observedJson} onChange={(event) => setObservedJson(event.target.value)} spellCheck={false} /></div>}
            <Button type="button" onClick={() => { void submit(); }} disabled={saving || !observedCanReview || (outcome === 'reviewer_matches_source' && !selected.canReview)}>{saving ? 'Saving…' : 'Record independent history review'}</Button>
            {!observedCanReview && <p role="note" className="text-xs text-amber-800">The independent observation must be complete before a match or conflict can be recorded.</p>}
            {outcome === 'reviewer_matches_source' && !selected.canReview && <p role="note" className="text-xs text-amber-800">Every reported historical line must be explicit before a source match can be recorded.</p>}
          </div>}
        </div>
      )}
    </section>
  );
}
