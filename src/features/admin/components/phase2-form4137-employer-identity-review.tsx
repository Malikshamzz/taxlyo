'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Year = 2024 | 2025 | 2026;
interface ReviewRecord {
  readonly taxYear: Year;
  readonly recipientFactId: string;
  readonly w2RecordId: string;
  readonly form4137SourceArtifactId: string;
  readonly w2SourceArtifactId: string | null;
  readonly recipient: 'primary' | 'spouse';
  readonly employerId: string;
  readonly form4137SourceName: string;
  readonly form4137PageLocator: string | null;
  readonly w2SourceName: string | null;
  readonly w2PageLocator: string | null;
  readonly reviewStatus: string;
  readonly canReview: boolean;
  readonly blockers: readonly string[];
}
interface SourcePair {
  readonly form4137SourceArtifactId: string;
  readonly w2SourceArtifactId: string;
  readonly form4137Source: { readonly signedUrl: string; readonly documentName: string; readonly pageLocator: string | null };
  readonly w2Source: { readonly signedUrl: string; readonly documentName: string; readonly pageLocator: string | null };
  readonly expiresInSeconds: number;
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  const body = await response.json().catch(() => null);
  if (!body || typeof body !== 'object') throw new Error('The employer identity review returned an invalid response.');
  if (!response.ok) {
    const message = (body as Record<string, unknown>).error;
    throw new Error(typeof message === 'string' ? message : 'The employer identity review request failed.');
  }
  return body as Record<string, unknown>;
}

export function Phase2Form4137EmployerIdentityReview() {
  const [taxYear, setTaxYear] = useState<Year>(2025);
  const [records, setRecords] = useState<ReviewRecord[]>([]);
  const [sourcesByPair, setSourcesByPair] = useState<Record<string, SourcePair>>({});
  const [formEinByPair, setFormEinByPair] = useState<Record<string, string>>({});
  const [w2EinByPair, setW2EinByPair] = useState<Record<string, string>>({});
  const [formPageByPair, setFormPageByPair] = useState<Record<string, string>>({});
  const [w2PageByPair, setW2PageByPair] = useState<Record<string, string>>({});
  const [unableByPair, setUnableByPair] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [activePair, setActivePair] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const prefix = useId();

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows: ReviewRecord[] = [];
      let afterId: string | null = null;
      do {
        const params = new URLSearchParams({ taxYear: String(taxYear) });
        if (afterId) params.set('afterId', afterId);
        const body = await readJson(await fetch(`/api/ms-admin/tax-reviews/phase2-form4137-employer-identities?${params}`, { cache: 'no-store' }));
        if (!Array.isArray(body.records)) throw new Error('The employer identity queue returned an invalid list.');
        rows.push(...body.records as ReviewRecord[]);
        const next = body.nextCursor;
        if (next !== null && typeof next !== 'string') throw new Error('The employer identity queue returned an invalid cursor.');
        afterId = next as string | null;
      } while (afterId);
      setRecords(rows);
      setSourcesByPair({});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The employer identity review queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadQueue(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadQueue]);

  function pairKey(record: ReviewRecord) {
    return `${record.recipientFactId}:${record.w2RecordId}`;
  }

  async function openSourcePair(record: ReviewRecord) {
    const key = pairKey(record);
    setError('');
    setNotice('');
    try {
      const params = new URLSearchParams({
        taxYear: String(record.taxYear),
        recipientFactId: record.recipientFactId,
        w2RecordId: record.w2RecordId,
      });
      const body = await readJson(await fetch(`/api/ms-admin/tax-reviews/phase2-form4137-employer-identities?${params}`, { cache: 'no-store' }));
      const pair = {
        form4137SourceArtifactId: body.form4137SourceArtifactId,
        w2SourceArtifactId: body.w2SourceArtifactId,
        form4137Source: body.form4137Source,
        w2Source: body.w2Source,
        expiresInSeconds: body.expiresInSeconds,
      } as SourcePair;
      if (typeof pair.form4137Source?.signedUrl !== 'string' || typeof pair.w2Source?.signedUrl !== 'string'
        || typeof pair.form4137SourceArtifactId !== 'string' || typeof pair.w2SourceArtifactId !== 'string') {
        throw new Error('The source-link response was incomplete.');
      }
      setSourcesByPair((previous) => ({ ...previous, [key]: pair }));
      setNotice('Private source links expire shortly. Open both documents and enter the EIN shown on each one.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The linked employer identity sources could not be opened.');
    }
  }

  async function submitReview(record: ReviewRecord) {
    const key = pairKey(record);
    const sources = sourcesByPair[key];
    if (!sources) {
      setError('Load and inspect both private source documents before saving the review.');
      return;
    }
    setActivePair(key);
    setError('');
    setNotice('');
    try {
      const formPage = Number(formPageByPair[key]);
      const w2Page = Number(w2PageByPair[key]);
      if (!Number.isInteger(formPage) || formPage < 1 || formPage > 300
        || !Number.isInteger(w2Page) || w2Page < 1 || w2Page > 300) {
        throw new Error('Enter the page numbers where the employer EINs appear in both source documents.');
      }
      const unable = unableByPair[key] === true;
      const body = await readJson(await fetch('/api/ms-admin/tax-reviews/phase2-form4137-employer-identities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear: record.taxYear,
          recipientFactId: record.recipientFactId,
          w2RecordId: record.w2RecordId,
          form4137SourceArtifactId: sources.form4137SourceArtifactId,
          w2SourceArtifactId: sources.w2SourceArtifactId,
          observedForm4137Ein: unable ? null : formEinByPair[key] ?? '',
          observedW2Ein: unable ? null : w2EinByPair[key] ?? '',
          unableToReconcile: unable,
          form4137SourcePage: formPage,
          w2SourcePage: w2Page,
        }),
      }));
      const review = body.review as Record<string, unknown> | undefined;
      if (!review || body.calculationPermitted !== false || body.verifiedFactCount !== 0) {
        throw new Error('The saved identity comparison did not return a review-only response.');
      }
      setNotice(`Saved an independent employer EIN comparison (${String(review.outcome).replaceAll('_', ' ')}). This does not release calculation.`);
      await loadQueue();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The employer identity comparison could not be saved.');
    } finally {
      setActivePair(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor={`${prefix}-year`}>Tax year</Label>
          <select id={`${prefix}-year`} value={taxYear} onChange={(event) => setTaxYear(Number(event.target.value) as Year)} className="flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm">
            <option value={2024}>2024</option><option value={2025}>2025</option><option value={2026}>2026 draft</option>
          </select>
        </div>
        <Button type="button" variant="outline" disabled={loading} onClick={() => void loadQueue()}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
        <span className="text-xs text-muted-foreground">{records.length} employer row(s) · latest review state shown</span>
      </div>
      <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
        Compare the EIN on the exact active W-2 source with the EIN on the taxpayer&apos;s Form 4137 source. This verifies employer identity across documents only; it does not compare tip amounts, determine qualification, or authorize a tax calculation.
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      {!loading && records.length === 0 && <p className="text-sm text-muted-foreground">No Form 4137 employer identity source links are waiting in this year&apos;s queue.</p>}
      <div className="space-y-3">
        {records.map((record) => {
          const key = pairKey(record);
          const sources = sourcesByPair[key];
          return (
            <article key={key} className="space-y-3 rounded-md border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">{record.recipient === 'primary' ? 'Primary' : 'Spouse'} · {record.employerId}</h3>
                <span className="rounded bg-muted px-2 py-1 text-xs">{record.reviewStatus}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Form 4137: {record.form4137SourceName}{record.form4137PageLocator ? ` · ${record.form4137PageLocator}` : ''}
                {' · '}W-2: {record.w2SourceName ?? 'no linked W-2 source'}{record.w2PageLocator ? ` · ${record.w2PageLocator}` : ''}
              </p>
              {!record.canReview && <ul className="list-disc space-y-1 pl-5 text-xs text-destructive">{record.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>}
              {record.canReview && (
                <>
                  <Button type="button" variant="outline" size="sm" onClick={() => void openSourcePair(record)}>Load private source links</Button>
                  {sources && (
                    <div className="flex flex-wrap gap-3 text-sm">
                      <a className="underline" href={sources.form4137Source.signedUrl} target="_blank" rel="noreferrer">Open Form 4137 · {sources.form4137Source.documentName}</a>
                      <a className="underline" href={sources.w2Source.signedUrl} target="_blank" rel="noreferrer">Open W-2 · {sources.w2Source.documentName}</a>
                    </div>
                  )}
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor={`${prefix}-${key}-form-ein`}>EIN shown on Form 4137</Label>
                      <Input id={`${prefix}-${key}-form-ein`} value={formEinByPair[key] ?? ''} onChange={(event) => setFormEinByPair((previous) => ({ ...previous, [key]: event.target.value }))} placeholder="12-3456789" disabled={!sources || unableByPair[key] === true} autoComplete="off" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${prefix}-${key}-w2-ein`}>EIN shown on W-2</Label>
                      <Input id={`${prefix}-${key}-w2-ein`} value={w2EinByPair[key] ?? ''} onChange={(event) => setW2EinByPair((previous) => ({ ...previous, [key]: event.target.value }))} placeholder="12-3456789" disabled={!sources || unableByPair[key] === true} autoComplete="off" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${prefix}-${key}-form-page`}>Form 4137 source page</Label>
                      <Input id={`${prefix}-${key}-form-page`} type="number" min={1} max={300} value={formPageByPair[key] ?? ''} onChange={(event) => setFormPageByPair((previous) => ({ ...previous, [key]: event.target.value }))} disabled={!sources} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`${prefix}-${key}-w2-page`}>W-2 source page</Label>
                      <Input id={`${prefix}-${key}-w2-page`} type="number" min={1} max={300} value={w2PageByPair[key] ?? ''} onChange={(event) => setW2PageByPair((previous) => ({ ...previous, [key]: event.target.value }))} disabled={!sources} />
                    </div>
                  </div>
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" checked={unableByPair[key] ?? false} onChange={(event) => setUnableByPair((previous) => ({ ...previous, [key]: event.target.checked }))} disabled={!sources} className="mt-0.5 size-4" />
                    <span>Unable to reconcile one or both EINs from the linked sources</span>
                  </label>
                  <Button type="button" disabled={!sources || activePair === key} onClick={() => void submitReview(record)}>
                    {activePair === key ? 'Saving…' : 'Save employer identity review'}
                  </Button>
                </>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
