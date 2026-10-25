'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface ReviewRecord {
  readonly taxYear: 2024 | 2025 | 2026;
  readonly recipientFactId: string;
  readonly sourceArtifactId: string;
  readonly recipient: 'primary' | 'spouse';
  readonly employerId: string;
  readonly sourceName: string;
  readonly sourcePageLocator: string | null;
  readonly signedSourceUrl: string;
  readonly reviewStatus: string;
  readonly canReview: boolean;
}

function errorMessage(value: unknown): string {
  if (value && typeof value === 'object' && 'error' in value && typeof value.error === 'string') return value.error;
  return 'Form 4137 line 1(c) review could not be completed.';
}

export function Phase2Form4137Line1CReview() {
  const [taxYear, setTaxYear] = useState<2024 | 2025 | 2026>(2025);
  const [records, setRecords] = useState<ReviewRecord[]>([]);
  const [selected, setSelected] = useState<ReviewRecord | null>(null);
  const [observedAmountDollars, setObservedAmountDollars] = useState('');
  const [sourcePage, setSourcePage] = useState('1');
  const [unableToReconcile, setUnableToReconcile] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows: ReviewRecord[] = [];
      let afterId: string | null = null;
      do {
        const params = new URLSearchParams({ taxYear: String(taxYear) });
        if (afterId) params.set('afterId', afterId);
        const response = await fetch(`/api/ms-admin/tax-reviews/phase2-form4137-line1c?${params}`, { cache: 'no-store' });
        const body = await response.json().catch(() => null);
        if (!response.ok || !body || typeof body !== 'object') throw new Error(errorMessage(body));
        const result = body as { records?: unknown; nextCursor?: unknown; calculationPermitted?: unknown; verifiedFactCount?: unknown };
        if (!Array.isArray(result.records) || result.calculationPermitted !== false || result.verifiedFactCount !== 0) {
          throw new Error('The Form 4137 line 1(c) queue returned an unexpected evidence status.');
        }
        rows.push(...result.records as ReviewRecord[]);
        if (typeof result.nextCursor === 'string') afterId = result.nextCursor;
        else if (result.nextCursor === null) afterId = null;
        else throw new Error('The Form 4137 line 1(c) queue returned an invalid cursor.');
      } while (afterId !== null);
      setRecords(rows);
      if (selected && !rows.some((row) => row.recipientFactId === selected.recipientFactId && row.employerId === selected.employerId)) {
        setSelected(null);
      }
    } catch (cause) {
      setRecords([]);
      setError(cause instanceof Error ? cause.message : 'The Form 4137 line 1(c) queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [selected, taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadQueue(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadQueue]);

  function openRecord(record: ReviewRecord) {
    setSelected(record);
    setObservedAmountDollars('');
    setSourcePage('1');
    setUnableToReconcile(false);
    setNotice('');
  }

  async function submitReview() {
    if (!selected) return;
    const page = Number(sourcePage);
    if (!Number.isInteger(page) || page < 1 || page > 300) {
      setError('Enter the page number where the employer amount appears, from 1 to 300.');
      return;
    }
    if (!unableToReconcile && !/^(0|[1-9]\d*)(?:\.\d{1,2})?$/.test(observedAmountDollars.trim())) {
      setError('Enter the amount shown on Form 4137 with no more than two decimal places. Use 0.00 for an explicit zero.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/ms-admin/tax-reviews/phase2-form4137-line1c', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear: selected.taxYear,
          recipientFactId: selected.recipientFactId,
          sourceArtifactId: selected.sourceArtifactId,
          recipient: selected.recipient,
          employerId: selected.employerId,
          observedAmountDollars: unableToReconcile ? null : observedAmountDollars.trim(),
          unableToReconcile,
          sourcePage: page,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(errorMessage(body));
      setNotice('The comparison was recorded as source evidence only. It does not approve the tax treatment or filing result.');
      await loadQueue();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Form 4137 line 1(c) review could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2">
          <Label htmlFor="phase2-4137-line1c-year">Tax year</Label>
          <select id="phase2-4137-line1c-year" value={taxYear} onChange={(event) => setTaxYear(Number(event.target.value) as 2024 | 2025 | 2026)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
            <option value={2024}>2024</option><option value={2025}>2025</option><option value={2026}>2026 draft</option>
          </select>
        </div>
        <Button type="button" variant="outline" disabled={loading || saving} onClick={() => void loadQueue()}>Refresh queue</Button>
        <p className="text-xs text-muted-foreground">The 2026 Form 4137 is draft-only. This queue never authorizes calculation.</p>
      </div>
      {loading && records.length === 0 && <p role="status" className="text-sm text-muted-foreground">Loading line 1(c) comparisons…</p>}
      {!loading && records.length === 0 && <p className="text-sm text-muted-foreground">No linked Form 4137 employer rows are waiting for source comparison in {taxYear}.</p>}
      {records.length > 0 && (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50"><tr><th className="p-2">Recipient</th><th className="p-2">Employer key</th><th className="p-2">Review status</th><th className="p-2">Source</th></tr></thead>
            <tbody>{records.map((record) => (
              <tr key={`${record.recipientFactId}:${record.employerId}`} className="border-t">
                <td className="p-2">{record.recipient}</td>
                <td className="p-2">{record.employerId}</td>
                <td className="p-2">{record.reviewStatus}</td>
                <td className="p-2"><Button type="button" size="sm" variant="outline" disabled={!record.canReview} onClick={() => openRecord(record)}>Review source</Button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {selected && (
        <div className="space-y-4 rounded-md border p-4">
          <div>
            <h3 className="font-medium">{selected.recipient} · {selected.employerId} · Form 4137 line 1(c)</h3>
            <p className="text-xs text-muted-foreground">First transcribe the amount from the exact employer row on the linked private Form 4137 without relying on the saved monthly facts. The server compares your observation with the saved amount, including applicable December timing adjustments, after you submit.</p>
          </div>
          <p className="text-sm">Source: {selected.sourceName}{selected.sourcePageLocator ? ` · ${selected.sourcePageLocator}` : ''}</p>
          <iframe title="Private Form 4137 source for line 1(c) review" src={selected.signedSourceUrl} className="h-[65vh] w-full rounded-md border" />
          <div className="grid gap-4 sm:grid-cols-3 sm:items-end">
            <div className="space-y-2"><Label htmlFor="phase2-4137-line1c-observed">Amount shown on Form 4137 ($)</Label><Input id="phase2-4137-line1c-observed" inputMode="decimal" value={observedAmountDollars} disabled={unableToReconcile} onChange={(event) => setObservedAmountDollars(event.target.value)} placeholder="0.00" /></div>
            <div className="space-y-2"><Label htmlFor="phase2-4137-line1c-page">Source page</Label><Input id="phase2-4137-line1c-page" inputMode="numeric" value={sourcePage} onChange={(event) => setSourcePage(event.target.value)} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={unableToReconcile} onChange={(event) => setUnableToReconcile(event.target.checked)} />Unable to reconcile from this source</label>
          </div>
          <div className="flex flex-wrap gap-2"><Button type="button" disabled={saving || !selected.canReview} onClick={() => void submitReview()}>{saving ? 'Recording…' : 'Record independent comparison'}</Button><Button type="button" variant="outline" disabled={saving} onClick={() => setSelected(null)}>Close source</Button></div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    </section>
  );
}
