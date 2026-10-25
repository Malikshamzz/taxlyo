'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  PHASE3_FARM_K1_INVENTORY_VERSION,
  type FarmPartnershipK1Inventory,
  type FarmPartnershipK1InventoryInput,
} from '@/engines/tax/accuracy/phase3-farm-partnership-k1-inventory-contract';

type TaxYear = 2024 | 2025 | 2026;
type Outcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
interface Source { readonly documentId: string; readonly fileName: string; readonly signedUrl: string }
interface RecordItem {
  readonly statementId: string;
  readonly statementSequence: number;
  readonly taxProfileId: string;
  readonly taxYear: TaxYear;
  readonly facts: FarmPartnershipK1Inventory;
  readonly factsSha256: string;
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

function blankAmount() { return { status: 'unresolved', amountDollars: null } as const; }

/** Builds an independent observation scaffold with no owner-reported amounts or classifications copied. */
export function createFarmK1InventoryObservationTemplate(facts: FarmPartnershipK1Inventory): FarmPartnershipK1InventoryInput {
  return {
    schemaVersion: PHASE3_FARM_K1_INVENTORY_VERSION,
    taxYear: facts.taxYear,
    coverageStatus: facts.coverageStatus,
    coverageSource: {
      documentId: facts.coverageSource.documentId,
      pageStart: facts.coverageSource.pageStart,
      pageEnd: facts.coverageSource.pageEnd,
    },
    entries: facts.entries.map((entry) => ({
      entryId: entry.entryId,
      partnershipName: '',
      partnershipEIN: '',
      partnershipTaxPeriodStart: '',
      partnershipTaxPeriodEnd: '',
      recipient: 'unresolved',
      farmTradeStatus: 'unresolved',
      partnerStatus: 'unresolved',
      finalK1: false,
      amendedK1: false,
      box14CodeA: blankAmount(),
      box14CodeB: blankAmount(),
      box14CodeC: blankAmount(),
      box20CodeAQ: blankAmount(),
      source: {
        documentId: entry.source.documentId,
        pageStart: entry.source.pageStart,
        pageEnd: entry.source.pageEnd,
      },
    })),
  };
}

function initialDraft(facts: FarmPartnershipK1Inventory): string {
  return JSON.stringify(createFarmK1InventoryObservationTemplate(facts), null, 2);
}

export function Phase3FarmK1InventoryReview() {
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
      const response = await fetch(`/api/ms-admin/tax-reviews/phase3-farm-k1-inventory?${query}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as QueueResponse | { error?: string } | null;
      if (!response.ok || !payload || !('records' in payload) || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) {
        throw new Error(payload && 'error' in payload && payload.error || 'The farm K-1 review queue could not be loaded.');
      }
      setQueue(payload);
      setRecords((current) => append ? [...current, ...payload.records] : [...payload.records]);
      setNextCursor(payload.nextCursor);
      setSelectedId((current) => append ? current : payload.records[0]?.statementId ?? '');
      if (!append) setObservedJson(payload.records[0] ? initialDraft(payload.records[0].facts) : '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The farm K-1 review queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => { void loadQueue(taxYear, null, false); }, 0); return () => window.clearTimeout(timer); }, [loadQueue, taxYear]);

  function selectRecord(record: RecordItem) {
    setSelectedId(record.statementId);
    setOutcome('reviewer_unable_to_reconcile');
    setObservedJson(initialDraft(record.facts));
    setNotice(null);
    setError(null);
  }

  async function submit() {
    if (!selected) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      let observedFacts: FarmPartnershipK1InventoryInput | undefined;
      if (outcome !== 'reviewer_unable_to_reconcile') {
        const parsed: unknown = JSON.parse(observedJson);
        observedFacts = parsed as FarmPartnershipK1InventoryInput;
      }
      const response = await fetch('/api/ms-admin/tax-reviews/phase3-farm-k1-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statementId: selected.statementId, outcome, ...(observedFacts ? { observedFacts } : {}) }),
      });
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || 'The farm K-1 comparison could not be recorded.');
      setNotice('The independent comparison was recorded. It confirms transcription only and does not approve Schedule SE treatment or permit calculation.');
      await loadQueue(taxYear, null, false);
    } catch (cause) {
      setError(cause instanceof SyntaxError ? 'Observed K-1 facts must be valid JSON.' : cause instanceof Error ? cause.message : 'The farm K-1 comparison could not be recorded.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4" aria-label="Farm partnership K-1 independent review">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1"><Label htmlFor="farm-k1-review-year">Tax year</Label><select id="farm-k1-review-year" className="h-10 rounded-md border bg-background px-3 text-sm" value={taxYear} onChange={(event) => setTaxYear(Number(event.target.value) as TaxYear)}><option value={2024}>2024</option><option value={2025}>2025</option><option value={2026}>2026 · draft only</option></select></div>
        <Button type="button" variant="outline" onClick={() => { void loadQueue(taxYear, null, false); }} disabled={loading}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
        {nextCursor && <Button type="button" variant="outline" onClick={() => { void loadQueue(taxYear, nextCursor, true); }} disabled={loading}>Load next page</Button>}
        {queue?.draftOnly && <span className="text-xs text-amber-800">2026 IRS draft · not for filing</span>}
      </div>
      {queue && <p className="text-xs text-muted-foreground">Current records {records.length} · suppressed from this reviewer {queue.suppressedRecordCount}. Queue results are source-transcription evidence only.</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-green-600/30 bg-green-600/5 p-2 text-sm">{notice}</p>}
      {records.length === 0 ? <p className="rounded-md border p-3 text-sm text-muted-foreground">No reviewable farm K-1 inventory was returned for this year.</p> : (
        <div className="grid gap-4 lg:grid-cols-[minmax(220px,0.8fr)_minmax(0,2fr)]">
          <nav aria-label="Farm K-1 inventory records" className="space-y-2">
            {records.map((record) => <button key={record.statementId} type="button" onClick={() => selectRecord(record)} className={`w-full rounded-md border p-3 text-left text-sm ${selected?.statementId === record.statementId ? 'border-primary bg-primary/5' : 'bg-background'}`}>
              <span className="block font-medium">Profile {record.taxProfileId.slice(0, 8)} · revision {record.statementSequence}</span>
              <span className="mt-1 block text-xs text-muted-foreground">{record.facts.coverageStatus} · {record.facts.entries.length} K-1 row(s) · {record.reviewOutcome}</span>
            </button>)}
          </nav>
          {selected && <div className="space-y-3 rounded-md border p-3">
            <div>
              <h3 className="font-medium">Tax year {selected.taxYear} · inventory revision {selected.statementSequence}</h3>
              <p className="mt-1 text-xs text-muted-foreground">Transcribe the complete list directly from the linked sources into the blank editor. The template preserves only source locations and application identifiers; it does not copy owner-reported names, classifications, or amounts.</p>
              {selected.facts.schemaVersion === 'phase3-farm-k1-inventory-v1' && <p role="note" className="mt-2 rounded border border-amber-500/40 bg-amber-500/5 p-2 text-xs">This historical owner record uses v1. Record any source discrepancy, but a source-match review stays blocked until the owner saves a v2 inventory with box 20 code AQ.</p>}
            </div>
            <div className="flex flex-wrap gap-2">{selected.sources.map((source) => <a key={source.documentId} className="inline-flex min-h-9 items-center rounded-md border px-3 text-sm underline" href={source.signedUrl} target="_blank" rel="noreferrer">Open {source.fileName}</a>)}</div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor="farm-k1-review-outcome">Comparison outcome</Label><select id="farm-k1-review-outcome" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={outcome} onChange={(event) => setOutcome(event.target.value as Outcome)}><option value="reviewer_unable_to_reconcile">Unable to reconcile</option><option value="reviewer_matches_source">Matches source</option><option value="reviewer_conflicts_with_source">Conflicts with source</option></select></div>
              <p className="self-end text-xs text-muted-foreground">For match/conflict, all listed K-1 data must be independently transcribed. The server stores only the observation digest and outcome.</p>
            </div>
            {outcome !== 'reviewer_unable_to_reconcile' && <div className="space-y-1"><Label htmlFor="farm-k1-observed-facts">Independent K-1 transcription JSON</Label><textarea id="farm-k1-observed-facts" className="min-h-72 w-full rounded-md border bg-background p-3 font-mono text-xs" value={observedJson} onChange={(event) => setObservedJson(event.target.value)} spellCheck={false} /></div>}
            <Button type="button" onClick={() => { void submit(); }} disabled={saving}>{saving ? 'Saving…' : 'Record independent review'}</Button>
          </div>}
        </div>
      )}
    </section>
  );
}

