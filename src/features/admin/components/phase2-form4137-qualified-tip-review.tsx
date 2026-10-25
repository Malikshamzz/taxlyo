'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  QUALIFIED_TIP_ELIGIBILITY_CRITERIA,
  type QualifiedTipEligibilityCriteria,
} from '@/engines/tax/accuracy/phase2-qualified-tip-eligibility-contract';
import { IRS_2026_TIPPED_OCCUPATION_CODES } from '@/engines/tax/accuracy/treasury-tipped-occupation-codes-2026';

interface Review {
  readonly id: string;
  readonly outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';
  readonly sourcePage: number;
  readonly createdAt: string;
  readonly reviewStatus: 'current' | 'stale' | 'superseded';
}

interface Employer {
  readonly employerId: string;
  readonly hasPositiveTipClaim: boolean;
  readonly reviews: readonly Review[];
  readonly eligibilityReviews: readonly {
    readonly id: string;
    readonly adjudicationStatus: 'eligible_candidate' | 'ineligible' | 'needs_review';
    readonly occupationCode: string | null;
    readonly sourcePage: number;
    readonly createdAt: string;
    readonly reviewStatus: 'current' | 'stale' | 'superseded';
  }[];
}

interface QueueRecord {
  readonly taxYear: number;
  readonly recipientFact: { readonly id: string; readonly recipient: 'primary' | 'spouse'; readonly employers: readonly Employer[] };
  readonly sourceArtifact: { readonly id: string; readonly documentName: string; readonly pageLocator: string | null };
}

interface QueueResponse {
  readonly records?: readonly QueueRecord[];
  readonly nextCursor?: string | null;
  readonly calculationPermitted?: boolean;
  readonly verifiedFactCount?: number;
}

function apiError(value: unknown): string {
  if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).error === 'string') {
    return (value as Record<string, unknown>).error as string;
  }
  return 'The Form 4137 qualified-tip review could not be completed.';
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function entryKey(record: QueueRecord): string {
  return `${record.recipientFact.id}:${record.sourceArtifact.id}`;
}

function emptyCriteria(): QualifiedTipEligibilityCriteria {
  return Object.fromEntries(QUALIFIED_TIP_ELIGIBILITY_CRITERIA.map(({ key }) => [key, null])) as unknown as QualifiedTipEligibilityCriteria;
}

function parseCriteriaValue(value: string): boolean | null {
  if (value === 'yes') return true;
  if (value === 'no') return false;
  return null;
}

export function Phase2Form4137QualifiedTipReview() {
  const [taxYear, setTaxYear] = useState<2025 | 2026>(2025);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm font-medium" htmlFor="form4137-review-year">Tax year</label>
        <select id="form4137-review-year" value={taxYear} onChange={(event) => setTaxYear(Number(event.target.value) as 2025 | 2026)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
          <option value={2025}>2025</option>
          <option value={2026}>2026 draft</option>
        </select>
      </div>
      <Phase2Form4137QualifiedTipReviewQueue key={taxYear} taxYear={taxYear} />
    </div>
  );
}

function Phase2Form4137QualifiedTipReviewQueue({ taxYear }: { readonly taxYear: 2025 | 2026 }) {
  const requestGeneration = useRef(0);
  const [records, setRecords] = useState<QueueRecord[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState('');
  const [selectedEmployerId, setSelectedEmployerId] = useState('');
  const [observedAmount, setObservedAmount] = useState('');
  const [sourcePage, setSourcePage] = useState('');
  const [unableToReconcile, setUnableToReconcile] = useState(false);
  const [criteria, setCriteria] = useState<QualifiedTipEligibilityCriteria>(emptyCriteria);
  const [occupationCode, setOccupationCode] = useState('');
  const [signedUrl, setSignedUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selected = useMemo(() => records.find((record) => entryKey(record) === selectedKey) ?? null, [records, selectedKey]);
  const employer = selected?.recipientFact.employers.find((row) => row.employerId === selectedEmployerId) ?? null;

  const loadQueue = useCallback(async (cursor?: string, append = false) => {
    const generation = ++requestGeneration.current;
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ taxYear: String(taxYear) });
      if (cursor) query.set('afterId', cursor);
      const response = await fetch(`/api/ms-admin/tax-reviews/phase2-form4137-qualified-tips?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || !body || typeof body !== 'object') throw new Error(apiError(body));
      const result = body as QueueResponse;
      if (generation !== requestGeneration.current) return;
      if (!Array.isArray(result.records) || result.calculationPermitted !== false || result.verifiedFactCount !== 0) {
        throw new Error('The Form 4137 review queue returned an invalid evidence status.');
      }
      if (result.records.some((row) => row.taxYear !== taxYear)) throw new Error('The review queue returned a different tax year.');
      setRecords((previous) => append ? [...previous, ...result.records!] : [...result.records!]);
      setNextCursor(typeof result.nextCursor === 'string' ? result.nextCursor : null);
      if (!append) {
        const first = result.records[0];
        setSelectedKey(first ? entryKey(first) : '');
        setSelectedEmployerId(first?.recipientFact.employers[0]?.employerId ?? '');
        setSignedUrl('');
      }
    } catch (cause) {
      if (generation === requestGeneration.current) setError(cause instanceof Error ? cause.message : 'The review queue could not be loaded.');
    } finally {
      if (generation === requestGeneration.current) setLoading(false);
    }
  }, [taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadQueue(); }, 0);
    return () => {
      window.clearTimeout(timer);
      requestGeneration.current += 1;
    };
  }, [loadQueue]);

  function clearEntry() {
    setObservedAmount('');
    setSourcePage('');
    setUnableToReconcile(false);
    setCriteria(emptyCriteria());
    setOccupationCode('');
    setSignedUrl('');
    setNotice('');
  }

  async function openSource() {
    if (!selected) return;
    setError('');
    setSignedUrl('');
    try {
      const query = new URLSearchParams({
        taxYear: String(selected.taxYear),
        recipientFactId: selected.recipientFact.id,
        sourceArtifactId: selected.sourceArtifact.id,
      });
      const response = await fetch(`/api/ms-admin/tax-reviews/phase2-form4137-qualified-tips?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || !body || typeof body !== 'object') throw new Error(apiError(body));
      const result = body as Record<string, unknown>;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || typeof result.signedUrl !== 'string') {
        throw new Error('The private source response returned an invalid evidence status.');
      }
      setSignedUrl(result.signedUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The private Form 4137 source could not be opened.');
    }
  }

  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !employer) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if (!unableToReconcile && !/^\d+(?:\.\d{1,2})?$/.test(observedAmount.trim())) {
        throw new Error('Enter the non-negative amount shown on the source page, with at most two decimal places.');
      }
      const page = Number(sourcePage);
      if (!Number.isInteger(page) || page < 1 || page > 300) throw new Error('Enter the source page number from 1 to 300.');
      const response = await fetch('/api/ms-admin/tax-reviews/phase2-form4137-qualified-tips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          reviewType: 'amount',
          recipientFactId: selected.recipientFact.id,
          sourceArtifactId: selected.sourceArtifact.id,
          employerId: employer.employerId,
          observedAmountDollars: unableToReconcile ? null : observedAmount,
          unableToReconcile,
          sourcePage: page,
        }),
      });
      const body = await readJson(response);
      if (!response.ok) throw new Error(apiError(body));
      if (!body || typeof body !== 'object'
        || (body as Record<string, unknown>).calculationPermitted !== false
        || (body as Record<string, unknown>).verifiedFactCount !== 0) {
        throw new Error('The saved review returned an invalid evidence status.');
      }
      setNotice('Comparison saved. It records source transcription only; tax eligibility and calculation permission remain unreviewed.');
      setObservedAmount('');
      setSourcePage('');
      setUnableToReconcile(false);
      await loadQueue();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The source comparison could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function submitEligibilityReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !employer) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const page = Number(sourcePage);
      if (!Number.isInteger(page) || page < 1 || page > 300) throw new Error('Enter the source page number from 1 to 300.');
      const response = await fetch('/api/ms-admin/tax-reviews/phase2-form4137-qualified-tips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewType: 'eligibility',
          taxYear,
          recipientFactId: selected.recipientFact.id,
          sourceArtifactId: selected.sourceArtifact.id,
          employerId: employer.employerId,
          sourcePage: page,
          occupationCode: criteria.occupationOnIrsList === true ? occupationCode || null : null,
          criteria,
        }),
      });
      const body = await readJson(response);
      if (!response.ok) throw new Error(apiError(body));
      if (!body || typeof body !== 'object'
        || (body as Record<string, unknown>).calculationPermitted !== false
        || (body as Record<string, unknown>).verifiedFactCount !== 0) {
        throw new Error('The eligibility review returned an invalid evidence status.');
      }
      const saved = (body as Record<string, unknown>).adjudication as Record<string, unknown> | undefined;
      const status = saved?.status;
      setNotice(status === 'eligible_candidate'
        ? 'Eligibility findings saved as a source-bound candidate. The review does not authorize calculation; 2026 remains draft-only.'
        : status === 'ineligible'
          ? 'Eligibility findings saved as ineligible. The claim remains blocked.'
          : 'Eligibility findings saved with unresolved criteria. The claim remains blocked.');
      setCriteria(emptyCriteria());
      setOccupationCode('');
      await loadQueue();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The eligibility adjudication could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Review each employer&apos;s reported qualified-tip amount against the linked private source, including an explicit zero. Form 4137 line 1(c) is total cash and charge tips; Schedule 1-A uses only a qualified subset. Positive amounts need a separate eligibility decision; source matches do not grant calculation permission. {taxYear === 2026 && 'The 2026 form is draft-only.'}
      </p>
      <p className="text-xs text-muted-foreground">The exact saved dollar amount is withheld during source transcription to reduce anchoring; compare the source before recording what it shows.</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" disabled={loading} onClick={() => void loadQueue()}>Refresh queue</Button>
      </div>
      {loading ? <p className="text-sm text-muted-foreground">Loading review queue…</p> : records.length === 0 ? (
        <p className="rounded-md border border-border p-3 text-sm text-muted-foreground">No linked qualified-tip amounts need source comparison for this year.</p>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1.5 text-sm">
              <span>Recipient source</span>
              <select value={selectedKey} onChange={(event) => { setSelectedKey(event.target.value); const next = records.find((row) => entryKey(row) === event.target.value); setSelectedEmployerId(next?.recipientFact.employers[0]?.employerId ?? ''); clearEntry(); }} className="h-10 w-full rounded-md border border-input bg-background px-3">
                {records.map((row) => <option key={entryKey(row)} value={entryKey(row)}>{row.recipientFact.recipient} · {row.sourceArtifact.documentName}{row.sourceArtifact.pageLocator ? ` · ${row.sourceArtifact.pageLocator}` : ''}</option>)}
              </select>
            </label>
            <label className="space-y-1.5 text-sm">
              <span>Employer amount</span>
              <select value={selectedEmployerId} onChange={(event) => { setSelectedEmployerId(event.target.value); clearEntry(); }} className="h-10 w-full rounded-md border border-input bg-background px-3">
                {selected?.recipientFact.employers.map((row) => <option key={row.employerId} value={row.employerId}>{row.employerId} · {row.hasPositiveTipClaim ? 'positive claim' : 'explicit zero'}</option>)}
              </select>
            </label>
          </div>
          {employer && (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-md border border-border p-3">
                <p className="text-sm font-medium">Amount transcription history</p>
                {employer.reviews.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No independent amount comparison recorded.</p> : (
                  <ul className="mt-2 space-y-1 text-sm">
                    {employer.reviews.map((review) => <li key={review.id}>{review.reviewStatus} · {review.outcome.replaceAll('_', ' ')} · page {review.sourcePage} · {new Date(review.createdAt).toLocaleString()}</li>)}
                  </ul>
                )}
              </div>
              <div className="rounded-md border border-border p-3">
                <p className="text-sm font-medium">Eligibility adjudication history</p>
                {employer.eligibilityReviews.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No independent eligibility decision recorded.</p> : (
                  <ul className="mt-2 space-y-1 text-sm">
                    {employer.eligibilityReviews.map((review) => <li key={review.id}>{review.reviewStatus} · {review.adjudicationStatus.replaceAll('_', ' ')} · {review.occupationCode ? `TTOC ${review.occupationCode} · ` : ''}page {review.sourcePage} · {new Date(review.createdAt).toLocaleString()}</li>)}
                  </ul>
                )}
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={!selected} onClick={() => void openSource()}>Open checksum-verified source</Button>
            {nextCursor && <Button type="button" variant="outline" disabled={loading} onClick={() => void loadQueue(nextCursor, true)}>Load more</Button>}
          </div>
          {signedUrl && <iframe title="Private Form 4137 source document" src={signedUrl} className="h-[32rem] w-full rounded-md border border-border" />}
          <form onSubmit={(event) => void submitReview(event)} className="grid gap-3 rounded-md border border-border p-3 md:grid-cols-[1fr_10rem_auto] md:items-end">
            <label className="space-y-1.5 text-sm">
              <span>Amount shown for this qualified-tip field ($)</span>
              <input type="text" inputMode="decimal" value={observedAmount} disabled={unableToReconcile} onChange={(event) => setObservedAmount(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" placeholder="0.00" />
            </label>
            <label className="space-y-1.5 text-sm">
              <span>Source page</span>
              <input type="number" min={1} max={300} step={1} required value={sourcePage} onChange={(event) => setSourcePage(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" />
            </label>
            <Button type="submit" disabled={saving || !employer}>{saving ? 'Saving…' : 'Save comparison'}</Button>
            <label className="flex items-center gap-2 text-sm md:col-span-3">
              <input type="checkbox" checked={unableToReconcile} onChange={(event) => setUnableToReconcile(event.target.checked)} />
              Unable to reconcile from this source (do not enter an amount)
            </label>
          </form>
          {employer && !employer.hasPositiveTipClaim && (
            <p className="rounded-md border border-border p-3 text-sm text-muted-foreground">
              This employer&apos;s reported amount is $0.00. Record an explicit source comparison for zero; eligibility adjudication applies only to a positive amount.
            </p>
          )}
          {employer?.hasPositiveTipClaim && <form onSubmit={(event) => void submitEligibilityReview(event)} className="space-y-4 rounded-md border border-border p-3">
            <div>
              <h3 className="text-sm font-semibold">Independent qualified-tip eligibility review</h3>
              <p className="mt-1 text-xs text-muted-foreground">
                A current amount match is required first. Mark each criterion from the source; unresolved stays unresolved. For 2025 and current 2026 guidance, the SSTB transition rule is supplied by the year-specific package and is not decided by the taxpayer-entered SSTB flag. 2026 remains draft-only.{' '}
                <a href="https://www.irs.gov/forms-pubs/occupations-that-customarily-and-regularly-received-tips-on-or-before-dec-31-2024" target="_blank" rel="noreferrer" className="underline">IRS occupation list</a>
              </p>
            </div>
            {QUALIFIED_TIP_ELIGIBILITY_CRITERIA.map((criterion) => (
              <label key={criterion.key} className="grid gap-2 text-sm md:grid-cols-[1fr_12rem] md:items-center">
                <span>{criterion.label}</span>
                <select
                  value={criteria[criterion.key] === true ? 'yes' : criteria[criterion.key] === false ? 'no' : ''}
                  onChange={(event) => setCriteria((previous) => ({ ...previous, [criterion.key]: parseCriteriaValue(event.target.value) }))}
                  className="h-9 rounded-md border border-input bg-background px-2"
                >
                  <option value="">Unresolved</option>
                  <option value="yes">Supported</option>
                  <option value="no">Not met</option>
                </select>
              </label>
            ))}
            <label className="grid gap-2 text-sm md:grid-cols-[1fr_12rem] md:items-center">
              <span>Source-matched Treasury Tipped Occupation Code</span>
              <select
                value={occupationCode}
                disabled={criteria.occupationOnIrsList !== true}
                onChange={(event) => setOccupationCode(event.target.value)}
                className="h-9 rounded-md border border-input bg-background px-2"
              >
                <option value="">Unresolved</option>
                {IRS_2026_TIPPED_OCCUPATION_CODES.map((code) => <option key={code} value={code}>TTOC {code}</option>)}
              </select>
            </label>
            <p className="text-xs text-muted-foreground">
              The reviewer must also confirm the reported amount on the same Form 4137 source before making an eligibility adjudication. Review status never sets calculation permission. {taxYear === 2026 && '2026 candidate findings remain draft-only.'}
            </p>
            <Button
              type="submit"
              disabled={saving || !employer || !employer.reviews.some((review) => review.reviewStatus === 'current' && review.outcome === 'reviewer_matches_source')}
            >
              {saving ? 'Saving…' : 'Save eligibility findings'}
            </Button>
          </form>}
        </>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      <p className="text-xs text-muted-foreground">Calculation permitted: no · Verified facts: 0</p>
    </div>
  );
}
