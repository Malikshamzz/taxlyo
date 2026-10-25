'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Year = 2024 | 2025 | 2026;
type Outcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';

interface Activity {
  readonly activityId?: string;
  readonly kind: string;
  readonly businessRecordUpdatedAt?: string | null;
  readonly activityName: string;
  readonly recipient: string;
  readonly reportedTipIncomeCents: number | null;
}

interface SourceDisposition {
  readonly sourceTable: 'business_profiles' | 'rental_properties';
  readonly sourceRecordId: string;
  readonly sourceUpdatedAt: string;
  readonly disposition: 'represented' | 'not_applicable';
  readonly activityId: string | null;
  readonly reason: string | null;
}

interface RecordRow {
  readonly inventoryAttestationId: string;
  readonly inventorySequence: number;
  readonly taxYear: Year;
  readonly inventory: {
    readonly schemaVersion: string;
    readonly activities: readonly Activity[];
    readonly sourceRecordCrosswalk?: readonly SourceDisposition[];
  };
  readonly activityCount: number;
  readonly inventorySha256: string;
  readonly sourceDocumentSha256: string;
  readonly sourceName: string;
  readonly sourcePageStart: number | null;
  readonly sourcePageEnd: number | null;
  readonly signedSourceUrl: string;
  readonly reviewOutcome: string;
  readonly canReview: boolean;
}

function formatCents(value: number | null, taxYear: Year) {
  return value === null ? (taxYear === 2024 ? 'Not applicable' : 'Unresolved') : `$${(value / 100).toFixed(2)}`;
}

function activityLabel(value: string) {
  return value.replaceAll('_', ' ');
}

export function Phase2Schedule1ABusinessTipInventoryReview() {
  const [taxYear, setTaxYear] = useState<Year>(2025);
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [pageRanges, setPageRanges] = useState<Record<string, { start: string; end: string }>>({});
  const [observedInventories, setObservedInventories] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [queueWarning, setQueueWarning] = useState('');

  const load = useCallback(async (append = false, cursor: string | null = null) => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ taxYear: String(taxYear) });
      if (cursor) query.set('afterProfileId', cursor);
      const response = await fetch(`/api/ms-admin/tax-reviews/phase2-schedule1a-business-tip-inventories?${query}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
      if (!response.ok || !payload || !Array.isArray(payload.records)) {
        const message = payload && typeof payload.error === 'string' ? payload.error : 'The activity inventory review queue could not be loaded.';
        throw new Error(message);
      }
      const pageRecords = payload.records as RecordRow[];
      const suppressed = payload.suppressedRecordCount;
      setQueueWarning(typeof suppressed === 'number' && suppressed > 0
        ? `${suppressed} inventory record${suppressed === 1 ? '' : 's'} could not be shown because its owner, checksum, or inventory digest did not validate.`
        : '');
      setRecords((current) => append
        ? [...current, ...pageRecords.filter((item) => !current.some((saved) => saved.inventoryAttestationId === item.inventoryAttestationId))]
        : pageRecords);
      const next = payload.nextCursor;
      setNextCursor(next === null ? null : typeof next === 'string' ? next : null);
      setPageRanges((current) => ({ ...current, ...Object.fromEntries(pageRecords.map((record) => [record.inventoryAttestationId, {
        start: String(record.sourcePageStart ?? 1),
        end: String(record.sourcePageEnd ?? 1),
      }])) }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The activity inventory review queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function review(record: RecordRow, outcome: Outcome) {
    const range = pageRanges[record.inventoryAttestationId] ?? { start: '1', end: '1' };
    const sourcePageStart = Number(range.start);
    const sourcePageEnd = Number(range.end);
    if (!Number.isInteger(sourcePageStart) || !Number.isInteger(sourcePageEnd)
      || sourcePageStart < 1 || sourcePageEnd < sourcePageStart || sourcePageEnd > 300) {
      setError('Enter a valid reviewed source page range from 1 through 300.');
      return;
    }
    let observedInventory: unknown;
    if (outcome === 'reviewer_conflicts_with_source') {
      try {
        observedInventory = JSON.parse(observedInventories[record.inventoryAttestationId] ?? '');
      } catch {
        setError('Enter the independently transcribed activity inventory as valid JSON before recording a conflict.');
        return;
      }
    }
    setSavingId(record.inventoryAttestationId);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/ms-admin/tax-reviews/phase2-schedule1a-business-tip-inventories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          inventoryAttestationId: record.inventoryAttestationId,
          outcome,
          ...(outcome === 'reviewer_conflicts_with_source' ? { observedInventory } : {}),
          sourcePageStart,
          sourcePageEnd,
        }),
      });
      const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
      if (!response.ok || !payload || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) {
        const message = payload && typeof payload.error === 'string' ? payload.error : 'The inventory review could not be saved.';
        throw new Error(message);
      }
      setNotice('Independent inventory review recorded. This does not establish inventory completeness or authorize calculation.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The inventory review could not be saved.');
    } finally {
      setSavingId('');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2">
          <Label htmlFor="phase2-business-tip-inventory-year">Tax year</Label>
          <select id="phase2-business-tip-inventory-year" value={taxYear} onChange={(event) => setTaxYear(Number(event.target.value) as Year)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
            <option value={2024}>2024 · activity inventory</option><option value={2025}>2025</option><option value={2026}>2026 · draft-only</option>
          </select>
        </div>
        <Button type="button" variant="outline" onClick={() => void load()} disabled={loading}>Refresh queue</Button>
        {taxYear === 2024 && <span className="text-xs text-muted-foreground">Activity coverage only; section 224 does not apply to 2024.</span>}
        {taxYear === 2026 && <span className="text-xs text-muted-foreground">Draft source comparison only; no 2026 calculation can be released.</span>}
      </div>
      {loading && records.length === 0 && <p role="status" className="text-sm text-muted-foreground">Loading activity inventory reviews…</p>}
      {!loading && records.length === 0 && <p className="text-sm text-muted-foreground">No {taxYear} activity inventory attestations are waiting in the review queue.</p>}
      {queueWarning && <p role="alert" className="text-sm text-destructive">{queueWarning} Resolve the evidence issue before treating this queue as complete.</p>}
      {records.map((record) => {
        const range = pageRanges[record.inventoryAttestationId] ?? { start: '1', end: '1' };
        return (
          <article key={record.inventoryAttestationId} className="space-y-3 rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-medium">{record.sourceName}</h3>
                <p className="text-xs text-muted-foreground">{record.activityCount} listed activities · inventory version {record.inventorySequence} · {record.reviewOutcome.replaceAll('_', ' ')}</p>
              </div>
              <span className="text-xs text-muted-foreground">{record.taxYear}{record.taxYear === 2026 ? ' draft-only' : ''}</span>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {record.inventory.activities.map((activity, index) => (
                <li key={`${activity.kind}:${activity.activityName}:${index}`} className="rounded-md bg-muted/35 px-3 py-2 text-sm">
                  <span className="font-medium">{activity.activityName}</span>
                  <span className="block text-xs text-muted-foreground">{activityLabel(activity.kind)} · {activity.recipient}{record.taxYear === 2024 ? '' : ` · reported tips ${formatCents(activity.reportedTipIncomeCents, record.taxYear)}`}{activity.businessRecordUpdatedAt ? ` · Schedule C row saved ${activity.businessRecordUpdatedAt}` : ''}</span>
                </li>
              ))}
              {record.inventory.activities.length === 0 && <li className="text-sm text-muted-foreground">Owner reported no Schedule C, E, or F activities.</li>}
            </ul>
            {record.inventory.schemaVersion === 'business-tip-inventory-v2' ? (
              <section className="rounded-md border p-3" aria-label="Saved profile-record crosswalk">
                <h4 className="text-sm font-medium">Saved profile-record crosswalk</h4>
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                  {(record.inventory.sourceRecordCrosswalk ?? []).map((source) => {
                    const linked = source.activityId
                      ? record.inventory.activities.find((activity) => activity.activityId === source.activityId)
                      : null;
                    return (
                      <li key={`${source.sourceTable}:${source.sourceRecordId}`}>
                        {source.sourceTable.replaceAll('_', ' ')} · {source.sourceRecordId} · saved {source.sourceUpdatedAt} · {source.disposition === 'represented'
                          ? `linked to ${linked?.activityName ?? 'an activity'}`
                          : `not applicable: ${source.reason ?? 'no reason supplied'}`}
                      </li>
                    );
                  })}
                  {(record.inventory.sourceRecordCrosswalk ?? []).length === 0 && <li>No saved business-profile or rental-property rows were listed in this crosswalk.</li>}
                </ul>
              </section>
            ) : (
              <p className="rounded-md border border-amber-500/40 p-3 text-xs text-muted-foreground">This is a legacy v1 snapshot without the required business-profile and rental-property crosswalk. The owner must refresh it before independent review can be recorded.</p>
            )}
            <details className="rounded-md border p-2">
              <summary className="cursor-pointer text-sm">Open linked inventory evidence</summary>
              <iframe title="Private business activity inventory source" src={record.signedSourceUrl} className="mt-2 h-[55vh] w-full rounded-md border" />
            </details>
            <div className="space-y-2">
              <Label htmlFor={`inventory-observed-${record.inventoryAttestationId}`}>Independently transcribed inventory, only when recording a conflict</Label>
              <textarea
                id={`inventory-observed-${record.inventoryAttestationId}`}
                value={observedInventories[record.inventoryAttestationId] ?? ''}
                onChange={(event) => setObservedInventories((current) => ({ ...current, [record.inventoryAttestationId]: event.target.value }))}
                placeholder={'{"schemaVersion":"business-tip-inventory-v2","activities":[{"activityId":"00000000-0000-4000-8000-000000000001","kind":"schedule_c","businessRecordId":"00000000-0000-4000-8000-000000000002","businessRecordUpdatedAt":"2025-01-01T00:00:00.000Z","activityName":"Consulting","recipient":"primary","reportedTipIncomeCents":0}],"sourceRecordCrosswalk":[{"sourceTable":"business_profiles","sourceRecordId":"00000000-0000-4000-8000-000000000003","sourceUpdatedAt":"2025-01-01T00:00:00.000Z","disposition":"represented","activityId":"00000000-0000-4000-8000-000000000001","reason":null}]}' }
                className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs"
                aria-describedby={`inventory-observed-help-${record.inventoryAttestationId}`}
              />
              <p id={`inventory-observed-help-${record.inventoryAttestationId}`} className="text-xs text-muted-foreground">
                For a conflict, enter the full independently transcribed list from the cited source pages. The server stores only its digest; raw reviewer text is not retained. Each activity needs activityId, kind, businessRecordId (UUID for Schedule C, null otherwise), its current row updatedAt value (null otherwise), activityName, recipient, and reportedTipIncomeCents (whole cents or null). Include each profile source row&apos;s table, id, current updatedAt value, activity link or not-applicable reason.
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto_auto] sm:items-end">
              <div className="space-y-2">
                <Label htmlFor={`inventory-start-${record.inventoryAttestationId}`}>First reviewed page</Label>
                <Input id={`inventory-start-${record.inventoryAttestationId}`} type="number" min={1} max={300} value={range.start} onChange={(event) => setPageRanges((current) => ({ ...current, [record.inventoryAttestationId]: { ...range, start: event.target.value } }))} />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`inventory-end-${record.inventoryAttestationId}`}>Last reviewed page</Label>
                <Input id={`inventory-end-${record.inventoryAttestationId}`} type="number" min={1} max={300} value={range.end} onChange={(event) => setPageRanges((current) => ({ ...current, [record.inventoryAttestationId]: { ...range, end: event.target.value } }))} />
              </div>
              <Button type="button" variant="outline" disabled={!record.canReview || savingId === record.inventoryAttestationId} onClick={() => void review(record, 'reviewer_matches_source')}>Matches source</Button>
              <Button type="button" variant="outline" disabled={!record.canReview || savingId === record.inventoryAttestationId} onClick={() => void review(record, 'reviewer_conflicts_with_source')}>Conflicts</Button>
              <Button type="button" variant="outline" disabled={!record.canReview || savingId === record.inventoryAttestationId} onClick={() => void review(record, 'reviewer_unable_to_reconcile')}>Unable to reconcile</Button>
            </div>
            {!record.canReview && <p className="text-xs text-destructive">You cannot review your own taxpayer source.</p>}
            <p className="text-xs text-muted-foreground">A match records agreement with the owner-submitted inventory and document. It does not prove that no activity or tip source was omitted, determine eligibility, or authorize a calculation.</p>
          </article>
        );
      })}
      {nextCursor && <Button type="button" variant="outline" onClick={() => void load(true, nextCursor)} disabled={loading}>Load more inventories</Button>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    </div>
  );
}
