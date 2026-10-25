'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type {
  ScheduleFInventoryValuationMethod,
} from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-versions';
import {
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
  SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1,
} from '@/engines/tax/accuracy/phase3-schedule-f-reported-facts-versions';

type TaxYear = 2024 | 2025 | 2026;
type Recipient = 'primary' | 'spouse' | 'unresolved';
type LineStatus = 'reported' | 'blank' | 'not_applicable' | 'unresolved';
type DescriptionStatus = 'reported' | 'blank' | 'unresolved';

export interface ScheduleFLineValue {
  readonly status: LineStatus;
  readonly amountDollars: number | null;
}

export interface ScheduleFDescriptionValue {
  readonly status: DescriptionStatus;
  readonly description: string | null;
}

export interface ScheduleFFacts {
  readonly schemaVersion: typeof SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION | typeof SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION_V1;
  readonly taxYear: TaxYear;
  readonly farmActivityId: string;
  readonly farmActivityName: string;
  readonly recipient: Recipient;
  readonly principalCropOrActivity: string | null;
  readonly principalActivityCode: string | null;
  readonly accountingMethod: 'cash' | 'accrual';
  readonly inventoryValuationMethod?: ScheduleFInventoryValuationMethod;
  readonly materialParticipation: 'yes' | 'no' | 'unresolved';
  readonly required1099Payments: 'yes' | 'no' | 'unresolved';
  readonly required1099Filing: 'yes' | 'no' | 'not_applicable' | 'unresolved';
  readonly cropInsuranceDeferralElection: 'checked' | 'unchecked' | 'not_applicable' | 'unresolved';
  readonly investmentAtRisk: 'all' | 'some' | 'blank' | 'unresolved';
  readonly reportedLineAmounts: Record<string, ScheduleFLineValue>;
  readonly line32Descriptions: Record<string, ScheduleFDescriptionValue>;
}

interface Activity {
  readonly activityId: string;
  readonly activityName: string;
  readonly recipient: Recipient;
  readonly kind?: string;
}

interface Statement {
  readonly id: string;
  readonly sequence: number;
  readonly farmActivityId: string;
  readonly facts: ScheduleFFacts | null;
  readonly sourceDocumentId: string;
  readonly sourceDocumentName: string | null;
  readonly sourcePageStart: number;
  readonly sourcePageEnd: number;
  readonly reviewOutcome: string;
  readonly currentRevision: boolean;
  readonly sourceFactsDigestCurrent: boolean;
}

interface DocumentOption {
  readonly id: string;
  readonly fileName: string;
}

interface LineCatalog {
  readonly amountLines: readonly string[];
  readonly cashMethodOnlyLines: readonly string[];
  readonly accrualMethodOnlyLines: readonly string[];
  readonly vehicleLoanInterestLine: string | null;
  readonly otherInterestLine: string;
}

interface WorkspaceResponse {
  readonly taxYear: TaxYear;
  readonly sourceState: string;
  readonly status: string;
  readonly authority: { readonly formUrl: string; readonly instructionsUrl: string };
  readonly lineCatalog: LineCatalog;
  readonly statements: readonly Statement[];
  readonly documents: readonly DocumentOption[];
  readonly farmActivities: readonly Activity[];
  readonly inventoryCurrent: boolean | null;
  readonly blockers: readonly string[];
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

const DESCRIPTION_LINES = ['32a', '32b', '32c', '32d', '32e', '32f'] as const;

function toCurrentScheduleFFacts(facts: ScheduleFFacts, patch: Partial<ScheduleFFacts> = {}): ScheduleFFacts {
  const accountingMethod = patch.accountingMethod ?? facts.accountingMethod;
  const requestedMethod = patch.inventoryValuationMethod ?? facts.inventoryValuationMethod;
  const inventoryValuationMethod: ScheduleFInventoryValuationMethod = accountingMethod === 'cash'
    ? 'not_applicable'
    : requestedMethod && requestedMethod !== 'not_applicable' ? requestedMethod : 'unresolved';
  return {
    ...facts,
    ...patch,
    schemaVersion: SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
    inventoryValuationMethod,
  };
}

export function createScheduleFBlankFacts(taxYear: TaxYear, activity: Activity, catalog: LineCatalog): ScheduleFFacts {
  const reportedLineAmounts = Object.fromEntries(catalog.amountLines.map((line) => [line, {
    status: catalog.accrualMethodOnlyLines.includes(line) ? 'not_applicable' : 'blank',
    amountDollars: null,
  } satisfies ScheduleFLineValue]));
  const line32Descriptions = Object.fromEntries(DESCRIPTION_LINES.map((line) => [line, {
    status: 'blank',
    description: null,
  } satisfies ScheduleFDescriptionValue]));
  return {
    schemaVersion: SCHEDULE_F_REPORTED_FACTS_SCHEMA_VERSION,
    taxYear,
    farmActivityId: activity.activityId,
    farmActivityName: activity.activityName,
    recipient: activity.recipient,
    principalCropOrActivity: null,
    principalActivityCode: null,
    accountingMethod: 'cash',
    inventoryValuationMethod: 'not_applicable',
    materialParticipation: 'unresolved',
    required1099Payments: 'unresolved',
    required1099Filing: 'unresolved',
    cropInsuranceDeferralElection: 'unresolved',
    investmentAtRisk: 'unresolved',
    reportedLineAmounts,
    line32Descriptions,
  };
}

export function Phase3ScheduleFReportedFactsWorkspace({ taxYear }: { readonly taxYear: TaxYear }) {
  const [workspace, setWorkspace] = useState<WorkspaceResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedActivityId, setSelectedActivityId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, ScheduleFFacts>>({});
  const [sourceDocumentIds, setSourceDocumentIds] = useState<Record<string, string>>({});
  const [sourcePageStarts, setSourcePageStarts] = useState<Record<string, string>>({});
  const [sourcePageEnds, setSourcePageEnds] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/tax-accuracy/federal-return/schedule-f?taxYear=${taxYear}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as WorkspaceResponse | { error?: string } | null;
      if (!response.ok || !payload || !('statements' in payload)) {
        throw new Error(payload && 'error' in payload && typeof payload.error === 'string' ? payload.error : 'Schedule F facts could not be loaded.');
      }
      setWorkspace(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Schedule F facts could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const activityOptions = useMemo(() => {
    if (!workspace) return [];
    return [...workspace.farmActivities];
  }, [workspace]);

  const effectiveSelectedActivityId = activityOptions.some((activity) => activity.activityId === selectedActivityId)
    ? selectedActivityId
    : activityOptions[0]?.activityId || '';
  const selectedStatement = workspace?.statements.find((statement) => statement.farmActivityId === effectiveSelectedActivityId);
  const selectedActivity = activityOptions.find((item) => item.activityId === effectiveSelectedActivityId);
  const selectedStatementFacts = selectedStatement?.facts ? toCurrentScheduleFFacts(selectedStatement.facts) : null;
  const facts = drafts[effectiveSelectedActivityId]
    ?? selectedStatementFacts
    ?? (workspace && selectedActivity ? createScheduleFBlankFacts(taxYear, selectedActivity, workspace.lineCatalog) : null);
  const sourceDocumentId = sourceDocumentIds[effectiveSelectedActivityId] ?? selectedStatement?.sourceDocumentId ?? '';
  const sourcePageStart = sourcePageStarts[effectiveSelectedActivityId] ?? String(selectedStatement?.sourcePageStart ?? 1);
  const sourcePageEnd = sourcePageEnds[effectiveSelectedActivityId] ?? String(selectedStatement?.sourcePageEnd ?? 1);

  function updateFacts(patch: Partial<ScheduleFFacts>) {
    if (!facts || !effectiveSelectedActivityId) return;
    setDrafts((current) => ({ ...current, [effectiveSelectedActivityId]: toCurrentScheduleFFacts(facts, patch) }));
  }

  function updateLine(line: string, patch: Partial<ScheduleFLineValue>) {
    if (!facts || !effectiveSelectedActivityId) return;
    setDrafts((current) => ({ ...current, [effectiveSelectedActivityId]: {
      ...toCurrentScheduleFFacts(facts),
      reportedLineAmounts: {
        ...facts.reportedLineAmounts,
        [line]: { ...facts.reportedLineAmounts[line], ...patch },
      },
    } }));
  }

  function updateDescription(line: string, patch: Partial<ScheduleFDescriptionValue>) {
    if (!facts || !effectiveSelectedActivityId) return;
    setDrafts((current) => ({ ...current, [effectiveSelectedActivityId]: {
      ...toCurrentScheduleFFacts(facts),
      line32Descriptions: {
        ...facts.line32Descriptions,
        [line]: { ...facts.line32Descriptions[line], ...patch },
      },
    } }));
  }

  function changeAccountingMethod(method: 'cash' | 'accrual') {
    if (!facts || !workspace || !effectiveSelectedActivityId) return;
    const methodOnly = new Set(method === 'cash' ? workspace.lineCatalog.accrualMethodOnlyLines : workspace.lineCatalog.cashMethodOnlyLines);
    const reportedLineAmounts = Object.fromEntries(Object.entries(facts.reportedLineAmounts).map(([line, value]) => {
      if (methodOnly.has(line)) return [line, { status: 'not_applicable', amountDollars: null } satisfies ScheduleFLineValue];
      if (value.status === 'not_applicable') return [line, { status: 'blank', amountDollars: null } satisfies ScheduleFLineValue];
      return [line, value];
    }));
    updateFacts({ accountingMethod: method, reportedLineAmounts,
      cropInsuranceDeferralElection: method === 'accrual' ? 'not_applicable' : 'unresolved' });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!facts) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch('/api/tax-accuracy/federal-return/schedule-f', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear,
          sourceDocumentId,
          sourcePageStart: Number(sourcePageStart),
          sourcePageEnd: Number(sourcePageEnd),
          facts: { ...facts, farmActivityName: facts.farmActivityName.trim(), principalCropOrActivity: facts.principalCropOrActivity?.trim() || null,
            principalActivityCode: facts.principalActivityCode?.trim() || null },
        }),
      });
      const payload = await response.json().catch(() => null) as { error?: string; saved?: boolean; calculationPermitted?: boolean; verifiedFactCount?: number } | null;
      if (!response.ok || !payload || payload.saved !== true || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) {
        throw new Error(payload && typeof payload.error === 'string' ? payload.error : 'The Schedule F transcription could not be saved.');
      }
      setNotice('Schedule F statement saved for independent source review. Reported farm amounts remain excluded from tax calculations.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Schedule F transcription could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  const selectedDocument = workspace?.documents.find((document) => document.id === sourceDocumentId);
  const methodOnlyLines = workspace && facts
    ? new Set(facts.accountingMethod === 'cash' ? workspace.lineCatalog.accrualMethodOnlyLines : workspace.lineCatalog.cashMethodOnlyLines)
    : new Set<string>();

  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Schedule F reported facts · {taxYear}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Transcribe every line from the selected source pages. This stores reported facts for review and does not calculate farm income or tax.
            {taxYear === 2026 ? ' The IRS form and instructions are draft-only.' : ''}
          </p>
        </div>
        <span className="rounded-full border px-2.5 py-1 text-xs font-medium">{workspace?.status.replaceAll('_', ' ') ?? 'loading'}</span>
      </div>
      {workspace && <p className="mt-2 text-xs text-muted-foreground">
        Source forms: <a className="underline" href={workspace.authority.formUrl} target="_blank" rel="noreferrer">Schedule F</a> · <a className="underline" href={workspace.authority.instructionsUrl} target="_blank" rel="noreferrer">Instructions</a>
      </p>}
      {loading ? <p role="status" className="mt-4 text-sm text-muted-foreground">Loading Schedule F facts and private documents…</p> : workspace && (
        <>
          {error && <p role="alert" className="mt-4 rounded-md border border-destructive/40 p-3 text-sm text-destructive">{error}</p>}
          {notice && <p role="status" className="mt-4 rounded-md border border-green-600/30 p-3 text-sm">{notice}</p>}
          {workspace.blockers.map((blocker) => <p key={blocker} className="mt-2 text-xs text-muted-foreground">{blocker}</p>)}
          {!workspace.inventoryCurrent && <p className="mt-3 rounded-md border border-amber-500/40 p-3 text-sm">
            Save a current 2024–2026 Schedule C/E/F activity inventory before entering or updating Schedule F facts. <Link className="underline" href="/income">Open the activity inventory</Link>.
          </p>}
          {workspace.inventoryCurrent && workspace.farmActivities.length === 0 && <p className="mt-3 rounded-md border border-dashed p-3 text-sm text-muted-foreground">
            The current activity inventory lists no Schedule F farm activity. Add a farm activity there before recording Schedule F facts.
          </p>}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`schedule-f-activity-${taxYear}`}>Farm activity</Label>
              <select id={`schedule-f-activity-${taxYear}`} value={effectiveSelectedActivityId} onChange={(event) => setSelectedActivityId(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                <option value="">Choose a farm activity from the current inventory</option>
                {activityOptions.map((activity) => <option key={activity.activityId} value={activity.activityId}>{activity.activityName} · {activity.recipient}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`schedule-f-document-${taxYear}`}>Private source document</Label>
              <select id={`schedule-f-document-${taxYear}`} value={sourceDocumentId} onChange={(event) => setSourceDocumentIds((current) => ({ ...current, [effectiveSelectedActivityId]: event.target.value }))} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                <option value="">Choose a document</option>
                {workspace.documents.map((document) => <option key={document.id} value={document.id}>{document.fileName}</option>)}
              </select>
              {selectedDocument && <p className="text-xs text-muted-foreground">The server re-hashes this private file before saving.</p>}
              {workspace.documents.length === 0 && <Link href="/documents" className="text-xs underline">Upload or view private documents</Link>}
            </div>
          </div>

          {facts && (
            <form onSubmit={save} className="mt-5 space-y-5">
              <section className="grid gap-3 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Schedule F header facts">
                <div className="space-y-2">
                  <Label htmlFor="schedule-f-activity-name">Farm activity name</Label>
                  <Input id="schedule-f-activity-name" required maxLength={255} value={facts.farmActivityName} readOnly
                    onChange={(event) => updateFacts({ farmActivityName: event.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="schedule-f-recipient">Taxpayer or spouse</Label>
                  <select id="schedule-f-recipient" value={facts.recipient} disabled
                    onChange={(event) => updateFacts({ recipient: event.target.value as Recipient })} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                    <option value="primary">Taxpayer</option><option value="spouse">Spouse</option><option value="unresolved">Unresolved</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="schedule-f-principal-crop">Principal crop or activity</Label>
                  <Input id="schedule-f-principal-crop" maxLength={255} value={facts.principalCropOrActivity ?? ''} onChange={(event) => updateFacts({ principalCropOrActivity: event.target.value || null })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="schedule-f-activity-code">Principal activity code</Label>
                  <Input id="schedule-f-activity-code" inputMode="numeric" maxLength={6} value={facts.principalActivityCode ?? ''} onChange={(event) => updateFacts({ principalActivityCode: event.target.value || null })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="schedule-f-accounting-method">Accounting method</Label>
                  <select id="schedule-f-accounting-method" value={facts.accountingMethod} onChange={(event) => changeAccountingMethod(event.target.value as 'cash' | 'accrual')} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                    <option value="cash">Cash</option><option value="accrual">Accrual</option>
                  </select>
                </div>
                {facts.accountingMethod === 'accrual' && (
                  <div className="space-y-2">
                    <Label htmlFor="schedule-f-inventory-method">Accrual inventory valuation method</Label>
                    <select id="schedule-f-inventory-method" value={facts.inventoryValuationMethod ?? 'unresolved'} onChange={(event) => updateFacts({ inventoryValuationMethod: event.target.value as ScheduleFInventoryValuationMethod })} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                      <option value="cost">Cost</option>
                      <option value="lower_of_cost_or_market">Lower of cost or market</option>
                      <option value="farm_price">Farm-price</option>
                      <option value="unit_livestock_price">Unit-livestock-price</option>
                      <option value="other">Another method (not farm-price or unit-livestock-price)</option>
                      <option value="unresolved">Unresolved</option>
                    </select>
                    <p className="text-xs text-muted-foreground">This identifies the Schedule F line 49 form branch from the farm records. It does not validate whether the inventory method is allowable or authorize tax calculation.</p>
                  </div>
                )}
                  <HeaderChoice label="Material participation" value={facts.materialParticipation} options={['yes', 'no', 'unresolved']} onChange={(value) => updateFacts({ materialParticipation: value as ScheduleFFacts['materialParticipation'] })} />
                <HeaderChoice label="Payments requiring Form 1099" value={facts.required1099Payments} options={['yes', 'no', 'unresolved']} onChange={(value) => updateFacts({ required1099Payments: value as ScheduleFFacts['required1099Payments'] })} />
                <HeaderChoice label="Form 1099 filing requirement met" value={facts.required1099Filing} options={['yes', 'no', 'not_applicable', 'unresolved']} onChange={(value) => updateFacts({ required1099Filing: value as ScheduleFFacts['required1099Filing'] })} />
                <HeaderChoice label="Crop insurance deferral election" value={facts.cropInsuranceDeferralElection} options={facts.accountingMethod === 'cash' ? ['checked', 'unchecked', 'unresolved'] : ['not_applicable']} onChange={(value) => updateFacts({ cropInsuranceDeferralElection: value as ScheduleFFacts['cropInsuranceDeferralElection'] })} />
                <HeaderChoice label="Investment at risk" value={facts.investmentAtRisk} options={['all', 'some', 'blank', 'unresolved']} onChange={(value) => updateFacts({ investmentAtRisk: value as ScheduleFFacts['investmentAtRisk'] })} />
              </section>

              <section className="space-y-3" aria-label="Schedule F line amounts">
                <div>
                  <h4 className="font-medium">Schedule F line amounts</h4>
                  <p className="text-xs text-muted-foreground">Enter whole dollars as shown. Preserve zero separately from blank and unresolved. Lines not used by the selected accounting method are marked not applicable.</p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {workspace.lineCatalog.amountLines.map((line) => {
                    const current = facts.reportedLineAmounts[line];
                    if (!current) return null;
                    const lineId = `schedule-f-line-${taxYear}-${line}`;
                    return <div key={line} className="grid grid-cols-[minmax(0,1fr)_120px] items-end gap-2 rounded-md border p-2">
                      <div className="space-y-1">
                        <Label htmlFor={`${lineId}-amount`}>Line {line}</Label>
                        <Input id={`${lineId}-amount`} type="number" step="1" inputMode="numeric" disabled={current.status !== 'reported'} value={current.status === 'reported' ? current.amountDollars ?? '' : ''}
                          onChange={(event) => updateLine(line, { status: 'reported', amountDollars: event.target.value === '' ? null : Number(event.target.value) })} />
                      </div>
                      <select aria-label={`Line ${line} status`} value={current.status} onChange={(event) => {
                        const status = event.target.value as LineStatus;
                        updateLine(line, { status, amountDollars: status === 'reported' ? current.amountDollars ?? 0 : null });
                      }} className="h-10 rounded-md border border-input bg-background px-2 text-xs">
                        <option value="reported">Reported</option><option value="blank">Blank</option><option value="unresolved">Unresolved</option>
                        {methodOnlyLines.has(line) && <option value="not_applicable">Not applicable</option>}
                      </select>
                    </div>;
                  })}
                </div>
              </section>

              <section className="space-y-3" aria-label="Schedule F line 32 descriptions">
                <div>
                  <h4 className="font-medium">Line 32 other-expense descriptions</h4>
                  <p className="text-xs text-muted-foreground">Record each description shown on the form or mark the space blank or unresolved.</p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {DESCRIPTION_LINES.map((line) => {
                    const current = facts.line32Descriptions[line];
                    return <div key={line} className="space-y-2 rounded-md border p-2">
                      <Label htmlFor={`schedule-f-description-${line}`}>Line {line} description</Label>
                      <Input id={`schedule-f-description-${line}`} maxLength={255} disabled={current.status !== 'reported'} value={current.description ?? ''}
                        onChange={(event) => updateDescription(line, { status: 'reported', description: event.target.value || null })} />
                      <select aria-label={`Line ${line} description status`} value={current.status} onChange={(event) => {
                        const status = event.target.value as DescriptionStatus;
                        updateDescription(line, { status, description: status === 'reported' ? current.description ?? '' : null });
                      }} className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs">
                        <option value="reported">Reported</option><option value="blank">Blank</option><option value="unresolved">Unresolved</option>
                      </select>
                    </div>;
                  })}
                </div>
              </section>

              <section className="grid gap-3 rounded-lg border p-3 sm:grid-cols-4" aria-label="Source page range">
                <div className="space-y-2"><Label htmlFor="schedule-f-page-start">First source page</Label><Input id="schedule-f-page-start" type="number" min={1} max={300} value={sourcePageStart} onChange={(event) => setSourcePageStarts((current) => ({ ...current, [effectiveSelectedActivityId]: event.target.value }))} required /></div>
                <div className="space-y-2"><Label htmlFor="schedule-f-page-end">Last source page</Label><Input id="schedule-f-page-end" type="number" min={1} max={300} value={sourcePageEnd} onChange={(event) => setSourcePageEnds((current) => ({ ...current, [effectiveSelectedActivityId]: event.target.value }))} required /></div>
                <div className="flex items-end sm:col-span-2"><Button type="submit" disabled={saving || !effectiveSelectedActivityId || !sourceDocumentId || !workspace.inventoryCurrent}>{saving ? 'Saving…' : 'Save immutable Schedule F statement'}</Button></div>
              </section>
            </form>
          )}

          <section className="mt-6 space-y-2" aria-label="Saved Schedule F statements">
            <h4 className="font-medium">Saved source statements</h4>
            {workspace.statements.length === 0 ? <p className="text-sm text-muted-foreground">No Schedule F statement has been saved for {taxYear}.</p> : workspace.statements.map((statement) => (
              <button key={statement.id} type="button" onClick={() => setSelectedActivityId(statement.farmActivityId)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-left text-sm hover:bg-muted/40">
                <span>{statement.facts?.farmActivityName ?? 'Unavailable farm activity'} · {statement.sourceDocumentName ?? 'source unavailable'} · pages {statement.sourcePageStart}–{statement.sourcePageEnd}</span>
                <span className="rounded-full border px-2 py-1 text-xs">{statement.reviewOutcome.replaceAll('_', ' ')}{statement.currentRevision ? '' : ' · superseded'}</span>
              </button>
            ))}
          </section>
        </>
      )}
    </div>
  );
}

function HeaderChoice({ label, value, options, onChange }: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly string[];
  readonly onChange: (value: string) => void;
}) {
  const id = `schedule-f-${label.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-')}`;
  return <div className="space-y-2">
    <Label htmlFor={id}>{label}</Label>
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
      {options.map((option) => <option key={option} value={option}>{option.replaceAll('_', ' ')}</option>)}
    </select>
  </div>;
}
