'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { createSchedule1PartIUnresolvedFacts, type Schedule1PartIReportedFacts, type Schedule1TaxYear } from '@/engines/tax/accuracy/phase3-schedule1-part-i-reported-facts-contract';

type Outcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
interface Source { readonly documentId: string; readonly fileName: string; readonly signedUrl: string }
interface RecordItem {
  readonly statementId: string;
  readonly statementSequence: number;
  readonly taxProfileId: string;
  readonly taxYear: Schedule1TaxYear;
  readonly recipient: 'primary' | 'spouse' | 'unresolved';
  readonly facts: Schedule1PartIReportedFacts;
  readonly factsSha256: string;
  readonly sourcePageStart: number;
  readonly sourcePageEnd: number;
  readonly source: Source;
  readonly reviewOutcome: string;
  readonly canReview: boolean;
}
interface QueueResponse {
  readonly taxYear: Schedule1TaxYear;
  readonly records: readonly RecordItem[];
  readonly nextCursor: string | null;
  readonly suppressedRecordCount: number;
  readonly draftOnly: boolean;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

function className() { return 'h-10 rounded-md border bg-background px-3 text-sm'; }

export function Phase3Schedule1PartIIndependentReview() {
  const [taxYear, setTaxYear] = useState<Schedule1TaxYear>(2025);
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

  const loadQueue = useCallback(async (year: Schedule1TaxYear, cursor: string | null, append: boolean) => {
    setLoading(true); setError(null);
    try {
      const query = new URLSearchParams({ taxYear: String(year) });
      if (cursor) query.set('afterProfileId', cursor);
      const response = await fetch(`/api/ms-admin/tax-reviews/phase3-schedule1-part-i?${query}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as QueueResponse | { error?: string } | null;
      if (!response.ok || !payload || !('records' in payload) || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) throw new Error(payload && 'error' in payload && payload.error || 'The Schedule 1 review queue could not be loaded.');
      setQueue(payload); setRecords((current) => append ? [...current, ...payload.records] : [...payload.records]); setNextCursor(payload.nextCursor);
      if (!append) {
        setSelectedId(payload.records[0]?.statementId ?? '');
        setOutcome('reviewer_unable_to_reconcile');
        setObservedJson(payload.records[0] ? JSON.stringify(createSchedule1PartIUnresolvedFacts(year, payload.records[0].recipient), null, 2) : '');
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The Schedule 1 review queue could not be loaded.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => { void loadQueue(taxYear, null, false); }, 0); return () => window.clearTimeout(timer); }, [taxYear, loadQueue]);

  function selectRecord(record: RecordItem) {
    setSelectedId(record.statementId); setOutcome('reviewer_unable_to_reconcile');
    setObservedJson(JSON.stringify(createSchedule1PartIUnresolvedFacts(record.taxYear, record.recipient), null, 2)); setNotice(null);
  }

  async function submit() {
    if (!selected) return;
    setSaving(true); setError(null); setNotice(null);
    try {
      let observedFacts: Schedule1PartIReportedFacts | undefined;
      if (outcome !== 'reviewer_unable_to_reconcile') observedFacts = JSON.parse(observedJson) as Schedule1PartIReportedFacts;
      const response = await fetch('/api/ms-admin/tax-reviews/phase3-schedule1-part-i', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statementId: selected.statementId, outcome, ...(observedFacts ? { observedFacts } : {}) }),
      });
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || 'The Schedule 1 source comparison could not be recorded.');
      setNotice('Independent Schedule 1 Part I/II transcription was appended. It does not establish income treatment or calculate tax.');
      await loadQueue(taxYear, null, false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'The Schedule 1 source comparison could not be recorded.'); }
    finally { setSaving(false); }
  }

  return (
    <section className="space-y-4" aria-label="Schedule 1 reported-facts independent review">
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">Independently transcribe the Form 1099-K header amount, every Schedule 1 Part I and Part II amount, line 2b and 19c dates, year-specific line 4, 7, 14, and 20 checkboxes, line 19b SSN-field status, and line 8z/24z type-and-amount details from the linked source. The observation starts unresolved and does not copy the owner’s saved values. The SSN itself is never stored.</p>
        <p className="text-xs text-muted-foreground">A match confirms transcription of these fields only. It does not prove classification, source completeness, taxability, or reconciliation to Form 1040.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1"><Label htmlFor="schedule1-part-i-review-year">Tax year</Label><select id="schedule1-part-i-review-year" className={className()} value={taxYear} onChange={(event) => setTaxYear(Number(event.target.value) as Schedule1TaxYear)}><option value={2024}>2024</option><option value={2025}>2025</option><option value={2026}>2026 · draft only</option></select></div>
        <Button type="button" variant="outline" onClick={() => { void loadQueue(taxYear, null, false); }} disabled={loading}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
        {nextCursor && <Button type="button" variant="outline" onClick={() => { void loadQueue(taxYear, nextCursor, true); }} disabled={loading}>Load next page</Button>}
        {queue?.draftOnly && <span className="text-xs text-amber-800">2026 IRS draft · not for filing</span>}
      </div>
      {queue && <p className="text-xs text-muted-foreground">Current records {records.length} · suppressed from this reviewer {queue.suppressedRecordCount}. Source comparisons remain review-only.</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-green-600/30 bg-green-600/5 p-2 text-sm">{notice}</p>}
      {records.length === 0 ? <p className="rounded-md border p-3 text-sm text-muted-foreground">No reviewable Schedule 1 statements were returned for this year.</p> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,2fr)]">
          <nav aria-label="Schedule 1 records" className="space-y-2">{records.map((record) => <button key={record.statementId} type="button" onClick={() => selectRecord(record)} className={`w-full rounded-md border p-3 text-left text-sm ${selected?.statementId === record.statementId ? 'border-primary bg-primary/5' : 'bg-background'}`}>
            <span className="block font-medium">Profile {record.taxProfileId.slice(0, 8)} · {record.recipient} · revision {record.statementSequence}</span><span className="mt-1 block text-xs text-muted-foreground">{record.reviewOutcome}</span>
          </button>)}</nav>
          {selected && <div className="space-y-3 rounded-md border p-3">
            <div><h3 className="font-medium">Tax year {selected.taxYear} · {selected.recipient} · revision {selected.statementSequence}</h3><p className="mt-1 text-xs text-muted-foreground">Source pages {selected.sourcePageStart}–{selected.sourcePageEnd}. Enter a complete independent transcription to mark a match or conflict.</p></div>
            <a className="inline-flex min-h-9 items-center rounded-md border px-3 text-sm underline" href={selected.source.signedUrl} target="_blank" rel="noreferrer">Open {selected.source.fileName}</a>
            <div className="grid gap-2 sm:grid-cols-2"><div className="space-y-1"><Label htmlFor="schedule1-part-i-review-outcome">Comparison outcome</Label><select id="schedule1-part-i-review-outcome" className={className()} value={outcome} onChange={(event) => setOutcome(event.target.value as Outcome)}><option value="reviewer_unable_to_reconcile">Unable to reconcile</option><option value="reviewer_matches_source">Matches source</option><option value="reviewer_conflicts_with_source">Conflicts with source</option></select></div><p className="self-end text-xs text-muted-foreground">Only comparison digests and outcome are stored.</p></div>
            {outcome !== 'reviewer_unable_to_reconcile' && <div className="space-y-1"><Label htmlFor="schedule1-part-i-review-facts">Independent Schedule 1 transcription JSON</Label><textarea id="schedule1-part-i-review-facts" className="min-h-80 w-full rounded-md border bg-background p-3 font-mono text-xs" value={observedJson} onChange={(event) => setObservedJson(event.target.value)} spellCheck={false} /></div>}
            <Button type="button" onClick={() => { void submit(); }} disabled={saving || (outcome === 'reviewer_matches_source' && !selected.canReview)}>{saving ? 'Saving…' : 'Record independent review'}</Button>
            {outcome === 'reviewer_matches_source' && !selected.canReview && <p role="note" className="text-xs text-amber-800">Every Schedule 1 amount line, supplemental field, and recipient must be explicit before a source match can be recorded.</p>}
          </div>}
        </div>
      )}
    </section>
  );
}
