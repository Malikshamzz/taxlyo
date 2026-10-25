'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  createScheduleFBlankFacts,
  type ScheduleFFacts,
  type ScheduleFLineValue,
  type ScheduleFDescriptionValue,
} from '@/features/dashboard/components/phase3-schedule-f-reported-facts-workspace';
import {
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1,
} from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-versions';

type TaxYear = 2024 | 2025 | 2026;
type ReviewOutcome = 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile';

interface LineCatalog {
  readonly amountLines: readonly string[];
  readonly cashMethodOnlyLines: readonly string[];
  readonly accrualMethodOnlyLines: readonly string[];
  readonly vehicleLoanInterestLine: string | null;
  readonly otherInterestLine: string;
}

interface QueueRecord {
  readonly statementId: string;
  readonly statementSequence: number;
  readonly taxProfileId: string;
  readonly taxYear: TaxYear;
  readonly farmActivityId: string;
  readonly facts: ScheduleFFacts;
  readonly sourceName: string;
  readonly sourceDocumentSha256: string;
  readonly sourcePageStart: number;
  readonly sourcePageEnd: number;
  readonly signedSourceUrl: string;
  readonly reviewOutcome: string;
  readonly canReview: boolean;
}

interface QueueResponse {
  readonly records: readonly QueueRecord[];
  readonly nextCursor: string | null;
  readonly suppressedRecordCount: number;
  readonly taxYear: TaxYear;
  readonly draftOnly: boolean;
  readonly lineCatalog: LineCatalog;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

const EMPTY_QUEUE_RECORDS: QueueRecord[] = [];
const descriptionLines = ['32a', '32b', '32c', '32d', '32e', '32f'] as const;

export function createScheduleFReviewObservation(record: QueueRecord, catalog: LineCatalog): ScheduleFFacts {
  const facts = createScheduleFBlankFacts(record.taxYear, {
    activityId: record.farmActivityId,
    activityName: '',
    recipient: 'unresolved',
  }, catalog);
  const accountingMethod = record.facts.accountingMethod;
  const methodOnlyLines = new Set(accountingMethod === 'cash' ? catalog.accrualMethodOnlyLines : catalog.cashMethodOnlyLines);
  const reportedLineAmounts = Object.fromEntries(Object.entries(facts.reportedLineAmounts).map(([line]) => [line,
    methodOnlyLines.has(line) ? { status: 'not_applicable', amountDollars: null } : { status: 'blank', amountDollars: null },
  ])) as Record<string, ScheduleFLineValue>;
  const legacyFacts = Object.fromEntries(Object.entries(facts).filter(([key]) => key !== 'inventoryValuationMethod')) as Omit<ScheduleFFacts, 'inventoryValuationMethod'>;
  const versionedBase = record.facts.schemaVersion === SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1
    ? { ...legacyFacts, schemaVersion: SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1 }
    : { ...facts, schemaVersion: SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION };
  return {
    ...versionedBase,
    farmActivityName: '',
    recipient: 'unresolved',
    principalCropOrActivity: null,
    principalActivityCode: null,
    accountingMethod,
    ...(record.facts.schemaVersion === SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION
      ? { inventoryValuationMethod: accountingMethod === 'cash' ? 'not_applicable' as const : 'unresolved' as const }
      : {}),
    materialParticipation: 'unresolved',
    required1099Payments: 'unresolved',
    required1099Filing: 'unresolved',
    cropInsuranceDeferralElection: accountingMethod === 'cash' ? 'unresolved' : 'not_applicable',
    investmentAtRisk: 'unresolved',
    reportedLineAmounts,
    ...(record.facts.schemaVersion === SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION
      ? { inventoryValuationMethod: accountingMethod === 'cash' ? 'not_applicable' : 'unresolved' }
      : {}),
  };
}

export function Phase3ScheduleFIndependentReview() {
  const [taxYear, setTaxYear] = useState<TaxYear>(2025);
  const [queue, setQueue] = useState<QueueResponse | null>(null);
  const [records, setRecords] = useState<QueueRecord[]>([]);
  const [selectedStatementId, setSelectedStatementId] = useState('');
  const [outcome, setOutcome] = useState<ReviewOutcome>('reviewer_unable_to_reconcile');
  const [observedFactsDraft, setObservedFactsDraft] = useState<ScheduleFFacts | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadQueue = useCallback(async (year: TaxYear, cursor: string | null, append: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({ taxYear: String(year) });
      if (cursor) query.set('afterProfileId', cursor);
      const response = await fetch(`/api/ms-admin/tax-reviews/phase3-schedule-f?${query.toString()}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as QueueResponse | { error?: string } | null;
      if (!response.ok || !payload || !('records' in payload) || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) {
        throw new Error(payload && 'error' in payload && typeof payload.error === 'string' ? payload.error : 'The Schedule F review queue could not be loaded.');
      }
      setQueue(payload);
      setRecords((current) => append ? [...current, ...payload.records] : [...payload.records]);
      setNextCursor(payload.nextCursor);
      if (!append) {
        setSelectedStatementId(payload.records[0]?.statementId ?? '');
        setOutcome('reviewer_unable_to_reconcile');
        setObservedFactsDraft(null);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Schedule F review queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadQueue(taxYear, null, false); }, 0);
    return () => window.clearTimeout(timer);
  }, [taxYear, loadQueue]);

  const currentQueue = queue?.taxYear === taxYear ? queue : null;
  const visibleRecords = currentQueue ? records : EMPTY_QUEUE_RECORDS;
  const selectedRecord = useMemo(() => visibleRecords.find((record) => record.statementId === selectedStatementId) ?? null, [visibleRecords, selectedStatementId]);
  const observedFacts = observedFactsDraft ?? (selectedRecord && currentQueue ? createScheduleFReviewObservation(selectedRecord, currentQueue.lineCatalog) : null);
  const methodOnlyLines = currentQueue && observedFacts
    ? new Set(observedFacts.accountingMethod === 'cash' ? currentQueue.lineCatalog.accrualMethodOnlyLines : currentQueue.lineCatalog.cashMethodOnlyLines)
    : new Set<string>();

  function updateFacts(patch: Partial<ScheduleFFacts>) {
    setObservedFactsDraft((current) => {
      const base = current ?? observedFacts;
      if (!base) return current;
      if (base.schemaVersion === SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1) return { ...base, ...patch };
      const accountingMethod = patch.accountingMethod ?? base.accountingMethod;
      const requestedInventoryMethod = patch.inventoryValuationMethod ?? base.inventoryValuationMethod;
      return {
        ...base,
        ...patch,
        inventoryValuationMethod: accountingMethod === 'cash'
          ? 'not_applicable'
          : requestedInventoryMethod && requestedInventoryMethod !== 'not_applicable' ? requestedInventoryMethod : 'unresolved',
      };
    });
  }

  function updateLine(line: string, patch: Partial<ScheduleFLineValue>) {
    setObservedFactsDraft((current) => {
      const base = current ?? observedFacts;
      return base ? {
        ...base,
        reportedLineAmounts: { ...base.reportedLineAmounts, [line]: { ...base.reportedLineAmounts[line], ...patch } },
      } : current;
    });
  }

  function updateDescription(line: string, patch: Partial<ScheduleFDescriptionValue>) {
    setObservedFactsDraft((current) => {
      const base = current ?? observedFacts;
      return base ? {
        ...base,
        line32Descriptions: { ...base.line32Descriptions, [line]: { ...base.line32Descriptions[line], ...patch } },
      } : current;
    });
  }

  function changeAccountingMethod(method: 'cash' | 'accrual') {
    if (!observedFacts || !currentQueue) return;
    const methodOnly = new Set(method === 'cash' ? currentQueue.lineCatalog.accrualMethodOnlyLines : currentQueue.lineCatalog.cashMethodOnlyLines);
    const reportedLineAmounts = Object.fromEntries(Object.entries(observedFacts.reportedLineAmounts).map(([line, value]) => {
      if (methodOnly.has(line)) return [line, { status: 'not_applicable', amountDollars: null } satisfies ScheduleFLineValue];
      if (value.status === 'not_applicable') return [line, { status: 'blank', amountDollars: null } satisfies ScheduleFLineValue];
      return [line, value];
    }));
    updateFacts({ accountingMethod: method, reportedLineAmounts,
      cropInsuranceDeferralElection: method === 'accrual' ? 'not_applicable' : 'unresolved' });
  }

  function selectStatement(statementId: string) {
    setSelectedStatementId(statementId);
    setOutcome('reviewer_unable_to_reconcile');
    setObservedFactsDraft(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRecord) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const body = {
        statementId: selectedRecord.statementId,
        outcome,
        ...(outcome === 'reviewer_unable_to_reconcile' ? {} : { observedFacts }),
      };
      const response = await fetch('/api/ms-admin/tax-reviews/phase3-schedule-f', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      const payload = await response.json().catch(() => null) as { error?: string; saved?: boolean; calculationPermitted?: boolean; verifiedFactCount?: number } | null;
      if (!response.ok || !payload || payload.saved !== true || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) {
        throw new Error(payload && typeof payload.error === 'string' ? payload.error : 'The independent Schedule F review could not be saved.');
      }
      setNotice('Digest-only Schedule F review saved. This source comparison does not approve or calculate a tax result.');
      await loadQueue(taxYear, null, false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The independent Schedule F review could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Open the linked source and independently transcribe all header facts, amount-line statuses and values, and line 32 descriptions. Only the canonical digest of your transcription is retained.
        {taxYear === 2026 ? ' The 2026 form is draft-only.' : ''}
      </p>
      <div className="grid gap-3 sm:grid-cols-[180px_auto] sm:items-end">
        <div className="space-y-2">
          <Label htmlFor="phase3-schedule-f-review-year">Tax year</Label>
          <select id="phase3-schedule-f-review-year" value={taxYear} onChange={(event) => setTaxYear(Number(event.target.value) as TaxYear)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
            <option value={2024}>2024</option><option value={2025}>2025</option><option value={2026}>2026 draft</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" disabled={loading} onClick={() => void loadQueue(taxYear, null, false)}>{loading ? 'Loading…' : 'Refresh queue'}</Button>
          {currentQueue && <span className="text-xs text-muted-foreground">{visibleRecords.length} source statements in queue · {currentQueue.suppressedRecordCount} withheld for stale or unverifiable evidence</span>}
        </div>
      </div>
      {error && <p role="alert" className="rounded-md border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-green-600/30 p-3 text-sm">{notice}</p>}
      {visibleRecords.length === 0 && !loading && currentQueue && <p className="rounded-md border p-3 text-sm text-muted-foreground">No current Schedule F statements are available for independent review.</p>}
      {visibleRecords.length > 0 && (
        <>
          <div className="space-y-2">
            <Label htmlFor="phase3-schedule-f-review-statement">Current owner statement</Label>
            <select id="phase3-schedule-f-review-statement" value={selectedStatementId} onChange={(event) => selectStatement(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
              {visibleRecords.map((record) => <option key={record.statementId} value={record.statementId}>{record.taxYear} · {record.facts.farmActivityName || 'Unnamed farm activity'} · {record.reviewOutcome.replaceAll('_', ' ')}</option>)}
            </select>
          </div>
          {selectedRecord && currentQueue && observedFacts && (
            <form onSubmit={save} className="space-y-5 rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm">
                  <p><span className="font-medium">Source:</span> {selectedRecord.sourceName}, pages {selectedRecord.sourcePageStart}–{selectedRecord.sourcePageEnd}</p>
                  <p className="text-xs text-muted-foreground">Activity {selectedRecord.farmActivityId} · statement {selectedRecord.statementSequence}</p>
                </div>
                <a className="inline-flex min-h-9 items-center rounded-md border px-3 text-sm underline" href={selectedRecord.signedSourceUrl} target="_blank" rel="noreferrer">Open private source</a>
              </div>

              <details className="rounded-md border p-3">
                <summary className="cursor-pointer text-sm font-medium">View owner-reported transcription for comparison</summary>
                <div className="mt-3 overflow-auto"><pre className="text-xs">{JSON.stringify(selectedRecord.facts, null, 2)}</pre></div>
              </details>

              <fieldset className="space-y-2">
                <legend className="font-medium">Source comparison outcome</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {([
                    ['reviewer_matches_source', 'Matches source'],
                    ['reviewer_conflicts_with_source', 'Conflicts with source'],
                    ['reviewer_unable_to_reconcile', 'Unable to reconcile'],
                  ] as const).map(([value, label]) => <label key={value} className="flex items-start gap-2 rounded-md border p-3 text-sm">
                    <input type="radio" name="schedule-f-review-outcome" value={value} checked={outcome === value} onChange={() => setOutcome(value)} />
                    <span>{label}</span>
                  </label>)}
                </div>
              </fieldset>

              {outcome !== 'reviewer_unable_to_reconcile' && (
                <>
                  <section className="grid gap-3 rounded-md border p-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Independent Schedule F header transcription">
                    <div className="space-y-2"><Label htmlFor="schedule-f-review-name">Farm activity name</Label><Input id="schedule-f-review-name" required maxLength={255} value={observedFacts.farmActivityName} onChange={(event) => updateFacts({ farmActivityName: event.target.value })} /></div>
                    <ReviewChoice label="Taxpayer or spouse" value={observedFacts.recipient} options={['primary', 'spouse', 'unresolved']} onChange={(value) => updateFacts({ recipient: value as ScheduleFFacts['recipient'] })} />
                    <div className="space-y-2"><Label htmlFor="schedule-f-review-crop">Principal crop or activity</Label><Input id="schedule-f-review-crop" maxLength={255} value={observedFacts.principalCropOrActivity ?? ''} onChange={(event) => updateFacts({ principalCropOrActivity: event.target.value || null })} /></div>
                    <div className="space-y-2"><Label htmlFor="schedule-f-review-code">Principal activity code</Label><Input id="schedule-f-review-code" inputMode="numeric" maxLength={6} value={observedFacts.principalActivityCode ?? ''} onChange={(event) => updateFacts({ principalActivityCode: event.target.value || null })} /></div>
                    <div className="space-y-2"><Label htmlFor="schedule-f-review-method">Accounting method</Label><select id="schedule-f-review-method" value={observedFacts.accountingMethod} onChange={(event) => changeAccountingMethod(event.target.value as 'cash' | 'accrual')} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="cash">Cash</option><option value="accrual">Accrual</option></select></div>
                    {observedFacts.accountingMethod === 'accrual' && selectedRecord.facts.schemaVersion === SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION && (
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor="schedule-f-review-inventory-method">Independently transcribed accrual inventory method</Label>
                        <select id="schedule-f-review-inventory-method" value={observedFacts.inventoryValuationMethod ?? 'unresolved'} onChange={(event) => updateFacts({ inventoryValuationMethod: event.target.value as NonNullable<ScheduleFFacts['inventoryValuationMethod']> })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                          <option value="cost">Cost</option>
                          <option value="lower_of_cost_or_market">Lower of cost or market</option>
                          <option value="farm_price">Farm-price</option>
                          <option value="unit_livestock_price">Unit-livestock-price</option>
                          <option value="other">Another method (not farm-price or unit-livestock-price)</option>
                          <option value="unresolved">Unresolved</option>
                        </select>
                        <p className="text-xs text-muted-foreground">Review the source pages for this reported method. This comparison does not decide whether the method is allowable.</p>
                      </div>
                    )}
                    {observedFacts.accountingMethod === 'accrual' && selectedRecord.facts.schemaVersion === SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1 && <p className="text-xs text-muted-foreground sm:col-span-2">This legacy v1 owner statement does not contain the inventory method needed to check the Schedule F line 49 branch. The owner must save a new v2 statement before that line can be reconciled.</p>}
                    <ReviewChoice label="Material participation" value={observedFacts.materialParticipation} options={['yes', 'no', 'unresolved']} onChange={(value) => updateFacts({ materialParticipation: value as ScheduleFFacts['materialParticipation'] })} />
                    <ReviewChoice label="Payments requiring Form 1099" value={observedFacts.required1099Payments} options={['yes', 'no', 'unresolved']} onChange={(value) => updateFacts({ required1099Payments: value as ScheduleFFacts['required1099Payments'] })} />
                    <ReviewChoice label="Form 1099 filing requirement met" value={observedFacts.required1099Filing} options={['yes', 'no', 'not_applicable', 'unresolved']} onChange={(value) => updateFacts({ required1099Filing: value as ScheduleFFacts['required1099Filing'] })} />
                    <ReviewChoice label="Crop insurance deferral election" value={observedFacts.cropInsuranceDeferralElection} options={observedFacts.accountingMethod === 'cash' ? ['checked', 'unchecked', 'unresolved'] : ['not_applicable']} onChange={(value) => updateFacts({ cropInsuranceDeferralElection: value as ScheduleFFacts['cropInsuranceDeferralElection'] })} />
                    <ReviewChoice label="Investment at risk" value={observedFacts.investmentAtRisk} options={['all', 'some', 'blank', 'unresolved']} onChange={(value) => updateFacts({ investmentAtRisk: value as ScheduleFFacts['investmentAtRisk'] })} />
                  </section>

                  <section className="space-y-3" aria-label="Independent Schedule F line transcription">
                    <h4 className="font-medium">Independent amount-line transcription</h4>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {currentQueue.lineCatalog.amountLines.map((line) => {
                        const current = observedFacts.reportedLineAmounts[line];
                        const id = `schedule-f-review-${selectedRecord.statementId}-${line}`;
                        return <div key={line} className="grid grid-cols-[minmax(0,1fr)_120px] items-end gap-2 rounded-md border p-2">
                          <div className="space-y-1"><Label htmlFor={`${id}-amount`}>Line {line}</Label><Input id={`${id}-amount`} type="number" step="1" inputMode="numeric" disabled={current.status !== 'reported'} value={current.status === 'reported' ? current.amountDollars ?? '' : ''} onChange={(event) => updateLine(line, { status: 'reported', amountDollars: event.target.value === '' ? null : Number(event.target.value) })} /></div>
                          <select aria-label={`Observed line ${line} status`} value={current.status} onChange={(event) => {
                            const status = event.target.value as ScheduleFLineValue['status'];
                            updateLine(line, { status, amountDollars: status === 'reported' ? current.amountDollars ?? 0 : null });
                          }} className="h-10 rounded-md border border-input bg-background px-2 text-xs">
                            <option value="reported">Reported</option><option value="blank">Blank</option><option value="unresolved">Unresolved</option>
                            {methodOnlyLines.has(line) && <option value="not_applicable">Not applicable</option>}
                          </select>
                        </div>;
                      })}
                    </div>
                  </section>

                  <section className="space-y-3" aria-label="Independent line 32 descriptions">
                    <h4 className="font-medium">Independent line 32 other-expense descriptions</h4>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {descriptionLines.map((line) => {
                        const current = observedFacts.line32Descriptions[line];
                        return <div key={line} className="space-y-2 rounded-md border p-2">
                          <Label htmlFor={`schedule-f-review-description-${line}`}>Line {line} description</Label>
                          <Input id={`schedule-f-review-description-${line}`} maxLength={255} disabled={current.status !== 'reported'} value={current.description ?? ''} onChange={(event) => updateDescription(line, { status: 'reported', description: event.target.value || null })} />
                          <select aria-label={`Observed line ${line} description status`} value={current.status} onChange={(event) => {
                            const status = event.target.value as ScheduleFDescriptionValue['status'];
                            updateDescription(line, { status, description: status === 'reported' ? current.description ?? '' : null });
                          }} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs"><option value="reported">Reported</option><option value="blank">Blank</option><option value="unresolved">Unresolved</option></select>
                        </div>;
                      })}
                    </div>
                  </section>
                </>
              )}
              <Button type="submit" disabled={saving || !selectedRecord.canReview || (outcome !== 'reviewer_unable_to_reconcile' && !observedFacts)}>{saving ? 'Saving…' : 'Save append-only review'}</Button>
              <p className="text-xs text-muted-foreground">Reviewer observation values are not stored. Only the digest and the outcome are retained. Review never permits tax calculation.</p>
            </form>
          )}
        </>
      )}
      {currentQueue && nextCursor && <Button type="button" variant="outline" disabled={loading} onClick={() => void loadQueue(taxYear, nextCursor, true)}>{loading ? 'Loading…' : 'Load next queue page'}</Button>}
      {currentQueue?.draftOnly && <p className="text-xs text-muted-foreground">2026 statements use the retained IRS draft form and instructions and remain draft-only.</p>}
    </div>
  );
}

function ReviewChoice({ label, value, options, onChange }: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly string[];
  readonly onChange: (value: string) => void;
}) {
  const id = `schedule-f-review-${label.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`;
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label><select id={id} value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{options.map((option) => <option key={option} value={option}>{option.replaceAll('_', ' ')}</option>)}</select></div>;
}
