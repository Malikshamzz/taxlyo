'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  PHASE3_CRP_PAYMENT_TIMING_VERSION,
  type CrpPaymentTimingAmountReconciliation,
  type CrpPaymentTimingFacts,
  type CrpPaymentTimingInput,
} from '@/engines/tax/accuracy/phase3-crp-payment-timing-contract';

type TaxYear = 2024 | 2025 | 2026;
type EventDraft = CrpPaymentTimingInput['events'][number];
type SourceRef = { documentId: string; pageStart: number; pageEnd: number };
interface DocumentOption { readonly id: string; readonly fileName: string }
interface SourceOption { readonly sourceRecordId: string; readonly label: string; readonly recipient: 'primary' | 'spouse' | 'unresolved'; readonly amountDollars: number; readonly codeAQStatus?: string }
interface WorkspaceResponse {
  readonly taxYear: TaxYear;
  readonly sourceState: string;
  readonly status: string;
  readonly currentMatch?: boolean;
  readonly statement: { readonly id: string; readonly sequence: number; readonly facts: CrpPaymentTimingFacts | null; readonly sourceBytesCurrent: boolean; readonly currentReview: boolean; readonly reviewOutcome: string } | null;
  readonly documents: readonly DocumentOption[];
  readonly sourceOptions: {
    readonly farmActivities: readonly SourceOption[];
    readonly farmPartnerships: readonly SourceOption[];
    readonly farmActivityInventoryCurrent: boolean;
    readonly farmPartnershipInventoryCurrent: boolean;
  };
  readonly sourceAmountReconciliation: CrpPaymentTimingAmountReconciliation;
  readonly blockers: readonly string[];
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

function blankSource(documentId = ''): SourceRef { return { documentId, pageStart: 1, pageEnd: 1 }; }

function toInputFacts(facts: CrpPaymentTimingFacts): CrpPaymentTimingInput {
  const strip = ({ documentId, pageStart, pageEnd }: SourceRef & { readonly documentSha256: string }) => ({ documentId, pageStart, pageEnd });
  return {
    schemaVersion: PHASE3_CRP_PAYMENT_TIMING_VERSION,
    taxYear: facts.taxYear,
    coverageStatus: facts.coverageStatus,
    coverageSource: strip(facts.coverageSource),
    events: facts.events.map((event) => ({
      ...event,
      paymentSource: strip(event.paymentSource),
      benefitStatusSource: event.benefitStatusSource ? strip(event.benefitStatusSource) : null,
    })),
  };
}

function emptyEvent(sourceKind: EventDraft['sourceKind'], sourceRecordId: string, documentId: string): EventDraft {
  return {
    eventId: crypto.randomUUID(),
    sourceKind,
    sourceRecordId,
    recipient: 'unresolved',
    dateReceived: { status: 'unresolved', value: null },
    amount: { status: 'unresolved', amountCents: null },
    benefitStatusAtReceipt: 'unresolved',
    paymentSource: blankSource(documentId),
    benefitStatusSource: null,
  };
}

function selectClassName() {
  return 'h-10 w-full rounded-md border bg-background px-3 text-sm';
}

function formatCents(amountCents: number | null): string {
  if (amountCents === null) return '';
  const cents = BigInt(amountCents);
  const whole = cents / 100n;
  const fraction = String(cents % 100n).padStart(2, '0');
  return `${whole}.${fraction}`;
}

function parseDollarAmountToCents(value: string): number | null {
  if (!/^\d+(?:\.\d{0,2})?$/.test(value)) return null;
  const [whole, fraction = ''] = value.split('.');
  const cents = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2));
  return cents <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(cents) : null;
}

export function Phase3CrpPaymentTimingWorkspace({ taxYear }: { readonly taxYear: TaxYear }) {
  const [workspace, setWorkspace] = useState<WorkspaceResponse | null>(null);
  const [coverageStatus, setCoverageStatus] = useState<CrpPaymentTimingInput['coverageStatus']>('unresolved');
  const [coverageSource, setCoverageSource] = useState<SourceRef>(blankSource());
  const [events, setEvents] = useState<EventDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/tax-accuracy/federal-return/crp-payment-timing?taxYear=${taxYear}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as WorkspaceResponse | { error?: string } | null;
      if (!response.ok || !payload || !('documents' in payload)) throw new Error(payload && 'error' in payload && payload.error || 'CRP payment timing evidence could not be loaded.');
      setWorkspace(payload);
      if (payload.statement?.facts) {
        const facts = toInputFacts(payload.statement.facts);
        setCoverageStatus(facts.coverageStatus);
        setCoverageSource(facts.coverageSource);
        setEvents(facts.events);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'CRP payment timing evidence could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [taxYear]);

  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  function updateEvent(index: number, patch: Partial<EventDraft>) {
    setEvents((current) => current.map((event, currentIndex) => currentIndex === index ? { ...event, ...patch } : event));
  }

  function updateEventSource(index: number, field: 'paymentSource' | 'benefitStatusSource', patch: Partial<SourceRef>) {
    setEvents((current) => current.map((event, currentIndex) => {
      if (currentIndex !== index) return event;
      const existing = event[field] ?? blankSource(workspace?.documents[0]?.id ?? '');
      return { ...event, [field]: { ...existing, ...patch } };
    }));
  }

  function addEvent() {
    const firstFarm = workspace?.sourceOptions.farmActivities[0];
    const firstK1 = workspace?.sourceOptions.farmPartnerships[0];
    if (!firstFarm && !firstK1) return;
    const sourceKind: EventDraft['sourceKind'] = firstFarm ? 'schedule_f_line4b' : 'k1_box20_code_aq';
    const sourceRecordId = firstFarm?.sourceRecordId ?? firstK1!.sourceRecordId;
    setEvents((current) => [...current, emptyEvent(sourceKind, sourceRecordId, workspace?.documents[0]?.id ?? '')]);
    setCoverageStatus('complete_with_payments');
  }

  async function save() {
    if (!workspace?.documents.some((document) => document.id === coverageSource.documentId)) {
      setError('Choose an uploaded document for the payment-source coverage statement.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const facts: CrpPaymentTimingInput = {
        schemaVersion: PHASE3_CRP_PAYMENT_TIMING_VERSION,
        taxYear,
        coverageStatus,
        coverageSource,
        events,
      };
      const response = await fetch('/api/tax-accuracy/federal-return/crp-payment-timing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ facts }),
      });
      const payload = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(payload?.error || 'CRP payment timing evidence could not be saved.');
      setNotice('Saved as a new source-linked revision. This does not calculate Schedule SE line 1b.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'CRP payment timing evidence could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  function sourceOptionsFor(event: EventDraft) {
    return event.sourceKind === 'schedule_f_line4b' ? workspace?.sourceOptions.farmActivities ?? [] : workspace?.sourceOptions.farmPartnerships ?? [];
  }

  if (loading && !workspace) return <section className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Loading {taxYear} CRP payment evidence…</section>;

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground shadow-sm" aria-label={`${taxYear} CRP payment timing evidence`}>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">CRP payment dates and Social Security status</h2>
        <p className="text-sm text-muted-foreground">Record each taxable CRP event from Schedule F line 4b or farm partnership K-1 box 20 code AQ. The event date and benefit status at that date need linked evidence. An annual K-1 amount alone does not establish payment-date attribution.</p>
        <p className="text-xs text-muted-foreground">2024 and 2025 use final IRS instructions. 2026 is draft-only. K-1 code AQ totals are checked after whole-dollar rounding; Schedule F line 4b is checked only as an upper bound because it includes other agricultural payments. These checks do not determine Schedule SE line 1b.</p>
      </div>
      {workspace?.sourceState === 'draft_only' && <p className="rounded border border-amber-500/40 bg-amber-500/5 p-2 text-sm">2026 IRS draft · not for filing · calculation disabled</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-green-600/30 bg-green-600/5 p-2 text-sm">{notice}</p>}
      {workspace?.statement && <p className="text-xs text-muted-foreground">Current revision {workspace.statement.sequence} · independent review {workspace.statement.reviewOutcome} · {workspace.currentMatch ? 'source transcription match' : 'not independently matched'}</p>}
      {workspace?.sourceAmountReconciliation && <p className="rounded border p-2 text-xs text-muted-foreground" role="status">
        Source amount checks · Schedule F: {workspace.sourceAmountReconciliation.scheduleFStatus.replaceAll('_', ' ')} · K-1: {workspace.sourceAmountReconciliation.k1Status.replaceAll('_', ' ')} · calculation remains disabled.
      </p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="crp-coverage-status">Payment-source coverage</Label>
          <select id="crp-coverage-status" className={selectClassName()} value={coverageStatus} onChange={(event) => {
            const next = event.target.value as CrpPaymentTimingInput['coverageStatus'];
            setCoverageStatus(next);
            if (next === 'complete_no_payments') setEvents([]);
          }}>
            <option value="unresolved">Unresolved / still checking</option>
            <option value="complete_no_payments">Complete · no CRP payments</option>
            <option value="complete_with_payments">Complete · CRP payments listed below</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="crp-coverage-document">Coverage statement source</Label>
          <select id="crp-coverage-document" className={selectClassName()} value={coverageSource.documentId} onChange={(event) => setCoverageSource({ ...coverageSource, documentId: event.target.value })}>
            <option value="">Select an uploaded document</option>
            {workspace?.documents.map((document) => <option key={document.id} value={document.id}>{document.fileName}</option>)}
          </select>
        </div>
        <div className="space-y-1"><Label htmlFor="crp-coverage-page-start">Coverage source first page</Label><Input id="crp-coverage-page-start" type="number" min="1" max="300" value={coverageSource.pageStart} onChange={(event) => setCoverageSource({ ...coverageSource, pageStart: Number(event.target.value) })} /></div>
        <div className="space-y-1"><Label htmlFor="crp-coverage-page-end">Coverage source last page</Label><Input id="crp-coverage-page-end" type="number" min="1" max="300" value={coverageSource.pageEnd} onChange={(event) => setCoverageSource({ ...coverageSource, pageEnd: Number(event.target.value) })} /></div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-medium">CRP payment events ({events.length})</h3>
        <Button type="button" variant="outline" onClick={addEvent} disabled={!workspace?.sourceOptions.farmActivities.length && !workspace?.sourceOptions.farmPartnerships.length}>Add payment event</Button>
      </div>
      {events.map((event, index) => {
        const sources = sourceOptionsFor(event);
        const paymentAmount = event.amount.status === 'reported' ? formatCents(event.amount.amountCents) : '';
        const paymentDate = event.dateReceived.status === 'reported' ? event.dateReceived.value : '';
        return (
          <article key={event.eventId} className="space-y-3 rounded-md border p-3">
            <div className="flex items-center justify-between gap-2"><h4 className="font-medium">Payment event {index + 1}</h4><Button type="button" variant="outline" onClick={() => setEvents((current) => {
              const next = current.filter((_, eventIndex) => eventIndex !== index);
              if (next.length === 0 && coverageStatus === 'complete_with_payments') setCoverageStatus('unresolved');
              return next;
            })}>Remove</Button></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor={`crp-source-kind-${index}`}>Reported source</Label><select id={`crp-source-kind-${index}`} className={selectClassName()} value={event.sourceKind} onChange={(change) => {
                const sourceKind = change.target.value as EventDraft['sourceKind'];
                const options = sourceKind === 'schedule_f_line4b' ? workspace?.sourceOptions.farmActivities ?? [] : workspace?.sourceOptions.farmPartnerships ?? [];
                updateEvent(index, { sourceKind, sourceRecordId: options[0]?.sourceRecordId ?? '' });
              }}><option value="schedule_f_line4b">Schedule F line 4b</option><option value="k1_box20_code_aq">Farm K-1 box 20 code AQ</option></select></div>
              <div className="space-y-1"><Label htmlFor={`crp-record-${index}`}>Schedule F activity / K-1 entry</Label><select id={`crp-record-${index}`} className={selectClassName()} value={event.sourceRecordId} onChange={(change) => updateEvent(index, { sourceRecordId: change.target.value })}><option value="">Select a current source record</option>{sources.map((source) => <option key={source.sourceRecordId} value={source.sourceRecordId}>{source.label}{source.codeAQStatus ? ` · code AQ ${source.codeAQStatus}` : ''}</option>)}</select></div>
              <div className="space-y-1"><Label htmlFor={`crp-recipient-${index}`}>Person whose self-employment income is reported</Label><select id={`crp-recipient-${index}`} className={selectClassName()} value={event.recipient} onChange={(change) => updateEvent(index, { recipient: change.target.value as EventDraft['recipient'] })}><option value="unresolved">Unresolved</option><option value="primary">Primary taxpayer</option><option value="spouse">Spouse</option></select></div>
              <div className="space-y-1"><Label htmlFor={`crp-date-status-${index}`}>Receipt date status</Label><select id={`crp-date-status-${index}`} className={selectClassName()} value={event.dateReceived.status} onChange={(change) => updateEvent(index, { dateReceived: change.target.value === 'reported' ? { status: 'reported', value: '' as `${number}-${number}-${number}` } : { status: 'unresolved', value: null } })}><option value="unresolved">Unresolved</option><option value="reported">Exact date reported</option></select></div>
              {event.dateReceived.status === 'reported' && <div className="space-y-1"><Label htmlFor={`crp-date-${index}`}>Date received</Label><Input id={`crp-date-${index}`} type="date" value={paymentDate} onChange={(change) => updateEvent(index, { dateReceived: { status: 'reported', value: change.target.value as `${number}-${number}-${number}` } })} /></div>}
              <div className="space-y-1"><Label htmlFor={`crp-amount-status-${index}`}>Payment amount status</Label><select id={`crp-amount-status-${index}`} className={selectClassName()} value={event.amount.status} onChange={(change) => updateEvent(index, { amount: change.target.value === 'reported' ? { status: 'reported', amountCents: null as unknown as number } : { status: 'unresolved', amountCents: null } })}><option value="unresolved">Unresolved</option><option value="reported">Reported amount</option></select></div>
              {event.amount.status === 'reported' && <div className="space-y-1"><Label htmlFor={`crp-amount-${index}`}>Amount attributable to this person ($)</Label><Input id={`crp-amount-${index}`} type="number" min="0" step="0.01" value={paymentAmount} onChange={(change) => updateEvent(index, { amount: { status: 'reported', amountCents: parseDollarAmountToCents(change.target.value) as number } })} /></div>}
              <div className="space-y-1"><Label htmlFor={`crp-benefit-${index}`}>Social Security status on the payment date</Label><select id={`crp-benefit-${index}`} className={selectClassName()} value={event.benefitStatusAtReceipt} onChange={(change) => updateEvent(index, { benefitStatusAtReceipt: change.target.value as EventDraft['benefitStatusAtReceipt'], benefitStatusSource: change.target.value === 'unresolved' ? null : event.benefitStatusSource ?? blankSource(workspace?.documents[0]?.id ?? '') })}><option value="unresolved">Unresolved</option><option value="receiving_retirement">Receiving retirement benefits</option><option value="receiving_disability">Receiving disability benefits</option><option value="receiving_both">Receiving both</option><option value="not_receiving">Not receiving benefits</option></select></div>
            </div>
            <div className="grid gap-3 rounded bg-muted/30 p-3 sm:grid-cols-2">
              <div className="space-y-1"><Label htmlFor={`crp-payment-document-${index}`}>Payment date and amount evidence</Label><select id={`crp-payment-document-${index}`} className={selectClassName()} value={event.paymentSource.documentId} onChange={(change) => updateEventSource(index, 'paymentSource', { documentId: change.target.value })}><option value="">Select an uploaded document</option>{workspace?.documents.map((document) => <option key={document.id} value={document.id}>{document.fileName}</option>)}</select></div>
              <div className="grid grid-cols-2 gap-2"><div className="space-y-1"><Label htmlFor={`crp-payment-page-start-${index}`}>First page</Label><Input id={`crp-payment-page-start-${index}`} type="number" min="1" max="300" value={event.paymentSource.pageStart} onChange={(change) => updateEventSource(index, 'paymentSource', { pageStart: Number(change.target.value) })} /></div><div className="space-y-1"><Label htmlFor={`crp-payment-page-end-${index}`}>Last page</Label><Input id={`crp-payment-page-end-${index}`} type="number" min="1" max="300" value={event.paymentSource.pageEnd} onChange={(change) => updateEventSource(index, 'paymentSource', { pageEnd: Number(change.target.value) })} /></div></div>
              {event.benefitStatusAtReceipt !== 'unresolved' && event.benefitStatusSource && <>
                <div className="space-y-1"><Label htmlFor={`crp-benefit-document-${index}`}>Benefit status evidence for this date</Label><select id={`crp-benefit-document-${index}`} className={selectClassName()} value={event.benefitStatusSource.documentId} onChange={(change) => updateEventSource(index, 'benefitStatusSource', { documentId: change.target.value })}><option value="">Select an uploaded document</option>{workspace?.documents.map((document) => <option key={document.id} value={document.id}>{document.fileName}</option>)}</select></div>
                <div className="grid grid-cols-2 gap-2"><div className="space-y-1"><Label htmlFor={`crp-benefit-page-start-${index}`}>First page</Label><Input id={`crp-benefit-page-start-${index}`} type="number" min="1" max="300" value={event.benefitStatusSource.pageStart} onChange={(change) => updateEventSource(index, 'benefitStatusSource', { pageStart: Number(change.target.value) })} /></div><div className="space-y-1"><Label htmlFor={`crp-benefit-page-end-${index}`}>Last page</Label><Input id={`crp-benefit-page-end-${index}`} type="number" min="1" max="300" value={event.benefitStatusSource.pageEnd} onChange={(change) => updateEventSource(index, 'benefitStatusSource', { pageEnd: Number(change.target.value) })} /></div></div>
              </>}
            </div>
          </article>
        );
      })}
      {workspace?.blockers.map((blocker) => <p key={blocker} className="rounded border p-2 text-xs text-muted-foreground">{blocker}</p>)}
      <div className="flex flex-wrap gap-2"><Button type="button" onClick={() => { void save(); }} disabled={saving || loading}>{saving ? 'Saving…' : 'Save new revision'}</Button><Button type="button" variant="outline" onClick={() => { void load(); }} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</Button></div>
    </section>
  );
}
