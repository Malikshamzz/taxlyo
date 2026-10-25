'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { QUALIFIED_TIP_ELIGIBILITY_CRITERIA } from '@/engines/tax/accuracy/phase2-w2-qualified-tip-contract';
import type { QualifiedTipEligibilityCriteria } from '@/engines/tax/accuracy/phase2-w2-qualified-tip-contract';

type ReviewOutcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
type AdjudicationStatus = 'eligible_candidate' | 'ineligible' | 'needs_review';

interface ReviewRecord {
  readonly taxYear: number;
  readonly record: {
    readonly id: string;
    readonly employerId: string;
    readonly recipient: 'primary' | 'spouse';
    readonly reportingStatus: 'original' | 'corrected_replacement';
    readonly box7Dollars: string;
    readonly qualifiedTipDollars: string;
    readonly correctsW2Id: string | null;
    readonly compensationLineCount: number;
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
    readonly amountOutcome: ReviewOutcome;
    readonly adjudicationStatus: AdjudicationStatus;
    readonly sourcePage: number;
    readonly occupationCode: string | null;
    readonly criteria: QualifiedTipEligibilityCriteria;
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

function blankCriteria(): QualifiedTipEligibilityCriteria {
  return Object.fromEntries(QUALIFIED_TIP_ELIGIBILITY_CRITERIA.map(({ key }) => [key, null])) as QualifiedTipEligibilityCriteria;
}

function errorMessage(body: unknown): string {
  if (body !== null && typeof body === 'object') {
    const error = (body as Record<string, unknown>).error;
    if (typeof error === 'string') return error;
  }
  return 'The W-2 qualified-tip review could not be completed.';
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function formatAmount(value: string): string {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : 'Malformed amount';
}

export function Phase2W2QualifiedTipReview() {
  const [records, setRecords] = useState<ReviewRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [taxYear, setTaxYear] = useState(2025);
  const [selectedRecordKey, setSelectedRecordKey] = useState('');
  const [observedAmount, setObservedAmount] = useState('');
  const [occupationCode, setOccupationCode] = useState('');
  const [criteria, setCriteria] = useState<QualifiedTipEligibilityCriteria>(blankCriteria());
  const [sourcePage, setSourcePage] = useState('');
  const [unableToReconcile, setUnableToReconcile] = useState(false);
  const [signedUrl, setSignedUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedRecord = records.find((record) => `${record.record.id}:${record.sourceArtifact.id}` === selectedRecordKey);
  const latestReview = selectedRecord?.reviews.find((review) => review.reviewStatus !== 'superseded');

  const clearForm = useCallback(() => {
    setObservedAmount('');
    setOccupationCode('');
    setCriteria(blankCriteria());
    setSourcePage('');
    setUnableToReconcile(false);
    setSignedUrl('');
    setNotice('');
  }, []);

  const loadQueue = useCallback(async (afterId?: string, append = false) => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ taxYear: String(taxYear) });
      if (afterId) query.set('afterId', afterId);
      const response = await fetch(`/api/ms-admin/tax-reviews/phase2-w2-qualified-tips?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as QueueResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || !Array.isArray(result.records)) {
        throw new Error('The W-2 tip review queue returned an unexpected evidence status.');
      }
      setRecords((previous) => append ? [...previous, ...result.records] : [...result.records]);
      setNextCursor(result.nextCursor);
      if (result.records.length > 0 && !append) {
        const first = result.records[0];
        setSelectedRecordKey(`${first.record.id}:${first.sourceArtifact.id}`);
      }
      if (result.records.length === 0 && !append) setSelectedRecordKey('');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'The W-2 qualified-tip queue could not be loaded.');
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
    setSignedUrl('');
    try {
      const query = new URLSearchParams({
        taxYear: String(taxYear),
        w2RecordId: selectedRecord.record.id,
        sourceArtifactId: selectedRecord.sourceArtifact.id,
      });
      const response = await fetch(`/api/ms-admin/tax-reviews/phase2-w2-qualified-tips?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as DocumentResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || typeof result.signedUrl !== 'string') {
        throw new Error('The tip-support source response returned an unexpected evidence status.');
      }
      setSignedUrl(result.signedUrl);
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'The private tip-support source could not be opened.');
    }
  }

  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRecord) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (!unableToReconcile && !/^\d+(?:\.\d{1,2})?$/.test(observedAmount.trim())) {
        throw new Error('Enter the qualified-tip amount read from the linked source, with no more than two decimal places.');
      }
      if (occupationCode.trim() && !/^\d{3}$/.test(occupationCode.trim())) {
        throw new Error('Enter the three-digit Treasury Tipped Occupation Code shown by the IRS list, or leave it unresolved.');
      }
      if (!/^[1-9]\d{0,2}$/.test(sourcePage.trim()) || Number(sourcePage) > 300) {
        throw new Error('Enter the page number containing the tip amount and eligibility evidence.');
      }
      const response = await fetch('/api/ms-admin/tax-reviews/phase2-w2-qualified-tips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          w2RecordId: selectedRecord.record.id,
          sourceArtifactId: selectedRecord.sourceArtifact.id,
          occupationCode: occupationCode.trim() || null,
          criteria,
          observedAmountDollars: unableToReconcile ? null : observedAmount.trim(),
          unableToReconcile,
          sourcePage: Number(sourcePage),
        }),
      });
      const body = await readJson(response);
      if (!response.ok || body === null || typeof body !== 'object') throw new Error(errorMessage(body));
      const result = body as {
        saved?: boolean;
        calculationPermitted?: boolean;
        verifiedFactCount?: number;
        review?: { amountOutcome?: ReviewOutcome; adjudicationStatus?: AdjudicationStatus };
      };
      if (result.saved !== true || result.calculationPermitted !== false || result.verifiedFactCount !== 0) {
        throw new Error('The saved review did not preserve its review-only status.');
      }
      setNotice(`Saved independent review · amount ${String(result.review?.amountOutcome ?? 'recorded').replaceAll('_', ' ')} · eligibility ${String(result.review?.adjudicationStatus ?? 'unresolved').replaceAll('_', ' ')}. No tax fact was promoted to calculation.`);
      clearForm();
      await loadQueue();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'The W-2 tip review could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <p className="rounded-md border bg-muted/30 p-3 text-sm text-muted-foreground">
        Compare the saved W-2 qualified-tip amount with the exact linked payroll source, then independently assess the IRS criteria. A current 2025 eligible candidate can pass only the qualified-tip eligibility gate; the calculation still must pass every other return check. All 2026 findings remain draft-only.
      </p>
      {error && <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-3 text-sm">{notice}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-40 gap-1 text-sm">
          <span>Tax year</span>
          <select className="h-10 rounded-md border bg-background px-3" value={taxYear} onChange={(event) => {
            clearForm();
            setRecords([]);
            setSelectedRecordKey('');
            setTaxYear(Number(event.target.value));
          }}>
            <option value={2025}>2025</option><option value={2026}>2026 · draft only</option>
          </select>
        </label>
        {records.length > 0 && (
          <label className="grid min-w-64 flex-1 gap-1 text-sm">
            <span>W-2 and tip-support source</span>
            <select className="h-10 rounded-md border bg-background px-3" value={selectedRecordKey} onChange={(event) => { clearForm(); setSelectedRecordKey(event.target.value); }}>
              {records.map((record) => <option key={`${record.record.id}:${record.sourceArtifact.id}`} value={`${record.record.id}:${record.sourceArtifact.id}`}>
                {record.record.employerId} · {record.record.recipient} · {formatAmount(record.record.qualifiedTipDollars)} · {record.sourceArtifact.documentName}
              </option>)}
            </select>
          </label>
        )}
        <Button type="button" variant="outline" onClick={() => void loadQueue()} disabled={loading}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
        {nextCursor && <Button type="button" variant="outline" onClick={() => void loadQueue(nextCursor, true)} disabled={loading}>Load more</Button>}
      </div>
      {loading && records.length === 0 && <p role="status" className="text-sm text-muted-foreground">Loading W-2 qualified-tip review queue…</p>}
      {!loading && records.length === 0 && <p className="text-sm text-muted-foreground">No positive W-2 qualified-tip claims with a checksum-matched support document are available for review in {taxYear}.</p>}

      {selectedRecord && (
        <>
          <div className="grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-2">
            <p><span className="font-medium">Employer: </span>{selectedRecord.record.employerId} · {selectedRecord.record.recipient}</p>
            <p><span className="font-medium">W-2 box 7: </span>{formatAmount(selectedRecord.record.box7Dollars)}</p>
            <p><span className="font-medium">Claimed qualified tips: </span>{formatAmount(selectedRecord.record.qualifiedTipDollars)} · {selectedRecord.record.compensationLineCount} classified line(s)</p>
            <p><span className="font-medium">W-2 record: </span>{selectedRecord.record.id.slice(0, 8)} · {selectedRecord.record.reportingStatus}{selectedRecord.record.correctsW2Id ? ' · corrected replacement' : ''}</p>
            <p><span className="font-medium">Linked tip-support source: </span>{selectedRecord.sourceArtifact.documentName}{selectedRecord.sourceArtifact.pageLocator ? ` · ${selectedRecord.sourceArtifact.pageLocator}` : ''}</p>
            {latestReview && <p><span className="font-medium">Latest review: </span>{latestReview.reviewStatus} · {latestReview.adjudicationStatus} · {latestReview.amountOutcome}</p>}
            <Button type="button" variant="outline" onClick={() => void openSelectedSource()}>Open private tip-support source</Button>
          </div>
          {signedUrl && (
            <iframe title="Private W-2 qualified-tip support source" src={signedUrl} className="h-[70vh] w-full rounded-md border" />
          )}

          <form onSubmit={(event) => void submitReview(event)} className="space-y-4 rounded-md border p-4">
            <h3 className="font-medium">Independent amount and eligibility review</h3>
            <label className="grid max-w-sm gap-1 text-sm">
              <span>Qualified-tip amount read from the linked source</span>
              <input
                className="h-10 rounded-md border bg-background px-3"
                inputMode="decimal"
                value={observedAmount}
                onChange={(event) => setObservedAmount(event.target.value)}
                disabled={unableToReconcile}
                placeholder="0.00"
              />
              <span className="text-xs text-muted-foreground">A source match proves transcription only. Tax-year rules and all return limits still apply.</span>
            </label>
            <label className="grid max-w-sm gap-1 text-sm">
              <span>IRS Treasury Tipped Occupation Code (TTOC)</span>
              <input
                className="h-10 rounded-md border bg-background px-3"
                inputMode="numeric"
                value={occupationCode}
                onChange={(event) => setOccupationCode(event.target.value)}
                placeholder="Not determined"
              />
            </label>
            <fieldset className="space-y-3">
              <legend className="text-sm font-medium">Review each statutory criterion against the source</legend>
              {QUALIFIED_TIP_ELIGIBILITY_CRITERIA.map((criterion) => (
                <label key={criterion.key} className="grid gap-1 rounded-md border border-border/70 p-3 text-sm md:grid-cols-[minmax(0,1fr)_10rem] md:items-center">
                  <span>
                    <span className="block font-medium">{criterion.label}</span>
                    <span className="block text-xs text-muted-foreground">{criterion.authority}</span>
                  </span>
                  <select
                    className="h-9 rounded-md border bg-background px-2"
                    value={criteria[criterion.key] === true ? 'yes' : criteria[criterion.key] === false ? 'no' : ''}
                    onChange={(event) => setCriteria((previous) => ({
                      ...previous,
                      [criterion.key]: event.target.value === 'yes' ? true : event.target.value === 'no' ? false : null,
                    }))}
                  >
                    <option value="">Not reconciled</option>
                    <option value="yes">Supported</option>
                    <option value="no">Not supported</option>
                  </select>
                </label>
              ))}
            </fieldset>
            <div className="grid max-w-sm gap-1 text-sm">
              <label htmlFor="phase2-w2-tip-source-page">Source page (1–300)</label>
              <input
                id="phase2-w2-tip-source-page"
                className="h-10 rounded-md border bg-background px-3"
                inputMode="numeric"
                value={sourcePage}
                onChange={(event) => setSourcePage(event.target.value)}
                placeholder="1"
              />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={unableToReconcile} onChange={(event) => setUnableToReconcile(event.target.checked)} className="mt-0.5 size-4 rounded border-input" />
              <span>I could not reconcile the reported qualified-tip amount to the linked source.</span>
            </label>
            <Button type="submit" disabled={saving}>{saving ? 'Saving review…' : 'Save independent review'}</Button>
          </form>
        </>
      )}
    </div>
  );
}
