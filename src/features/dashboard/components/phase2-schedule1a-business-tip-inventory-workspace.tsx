'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type TaxYear = 2024 | 2025 | 2026;
type ActivityKind = 'schedule_c' | 'schedule_e_rental' | 'schedule_e_royalty' | 'schedule_e_other' | 'schedule_f' | 'other_business_activity';
type EditableActivityKind = ActivityKind | '';
type Recipient = 'primary' | 'spouse' | 'unresolved';
type SourceTable = 'business_profiles' | 'rental_properties' | 'tax_1099_forms';
type SourceDisposition = 'unresolved' | 'represented' | 'not_applicable';

interface DocumentOption {
  readonly id: string;
  readonly file_name: string;
  readonly created_at: string;
}

interface ScheduleCBusiness {
  readonly id: string;
  readonly businessName: string;
  readonly recipient: 'primary' | 'spouse';
  readonly updatedAt: string;
}

interface Activity {
  readonly key: string;
  readonly activityId: string;
  readonly kind: EditableActivityKind;
  readonly businessRecordId: string | null;
  readonly businessRecordUpdatedAt: string | null;
  readonly activityName: string;
  readonly recipient: Recipient;
  readonly tipAmount: string;
}

interface ProfileBusinessSource {
  readonly id: string;
  readonly businessName: string;
  readonly businessActivity: string | null;
  readonly occupation: string | null;
  readonly isFarmer: boolean;
  readonly isFisherman: boolean;
  readonly isAirbnbHost: boolean;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly updatedAt: string;
}

interface RentalPropertySource {
  readonly id: string;
  readonly description: string;
  readonly propertyType: string;
  readonly isActive: boolean;
  readonly updatedAt: string;
}

interface InformationReturnSource {
  readonly id: string;
  readonly formType: '1099_nec' | '1099_k' | '1099_misc';
  readonly payerName: string;
  readonly recipient: 'primary' | 'spouse';
  readonly reportingStatus: 'original' | 'corrected_replacement' | 'duplicate_disputed';
  readonly updatedAt: string;
}

interface SourceCrosswalkRow {
  readonly sourceTable: SourceTable;
  readonly sourceRecordId: string;
  readonly sourceUpdatedAt: string;
  readonly disposition: SourceDisposition;
  readonly activityId: string | null;
  readonly reason: string;
}

interface InventoryResponse {
  readonly taxYear: number;
  readonly status: string;
  readonly inventory: null | {
    readonly id: string;
    readonly activityCount: number | null;
    readonly sourceDocumentId: string;
    readonly reviewOutcome: string;
    readonly activityInventory: null | {
      readonly schemaVersion?: string;
      readonly activities: readonly {
        readonly activityId?: string;
        readonly kind: ActivityKind;
        readonly businessRecordId: string | null;
        readonly businessRecordUpdatedAt?: string | null;
        readonly activityName: string;
        readonly recipient: Recipient;
        readonly reportedTipIncomeCents: number | null;
      }[];
      readonly sourceRecordCrosswalk?: readonly {
        readonly sourceTable: SourceTable;
        readonly sourceRecordId: string;
        readonly sourceUpdatedAt: string;
        readonly disposition: 'represented' | 'not_applicable';
        readonly activityId: string | null;
        readonly reason: string | null;
      }[];
    };
  };
  readonly currentScheduleCBusinesses: readonly ScheduleCBusiness[];
  readonly currentProfileSources: {
    readonly businessProfiles: readonly ProfileBusinessSource[];
    readonly rentalProperties: readonly RentalPropertySource[];
    readonly informationReturns: readonly InformationReturnSource[];
  };
  readonly sourceCrosswalkCurrent: boolean;
  readonly tipDeductionApplicable?: boolean;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
  readonly blockers: readonly string[];
}

const activityLabels: Record<ActivityKind, string> = {
  schedule_c: 'Schedule C business',
  schedule_e_rental: 'Schedule E rental',
  schedule_e_royalty: 'Schedule E royalty',
  schedule_e_other: 'Other Schedule E activity',
  schedule_f: 'Schedule F farm activity',
  other_business_activity: 'Other business activity',
};

const sourceTableLabels: Record<SourceTable, string> = {
  business_profiles: 'Saved business profile',
  rental_properties: 'Saved rental property',
  tax_1099_forms: 'Saved Form 1099',
};

function centsFromDollars(value: string): number | null {
  if (!value.trim()) return null;
  if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return Number.NaN;
  const [whole, fraction = ''] = value.trim().split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : Number.NaN;
}

function dollarsFromCents(value: number | null): string {
  return value === null ? '' : (value / 100).toFixed(2);
}

async function readAllDocuments(): Promise<DocumentOption[]> {
  const documents: DocumentOption[] = [];
  let page: number | null = 0;
  while (page !== null) {
    const response = await fetch(`/api/documents?page=${page}`, { cache: 'no-store' });
    const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
    if (!response.ok || !payload || !Array.isArray(payload.documents)) throw new Error('Private documents could not be loaded.');
    documents.push(...payload.documents as DocumentOption[]);
    const next = payload.nextPage;
    if (next !== null && (!Number.isInteger(next) || Number(next) <= page)) throw new Error('The private document list returned an invalid page cursor.');
    page = next === null ? null : Number(next);
  }
  return documents;
}

export function Phase2Schedule1ABusinessTipInventoryWorkspace({ taxYear }: { readonly taxYear: TaxYear }) {
  const documentSelectId = useId();
  const [documents, setDocuments] = useState<DocumentOption[]>([]);
  const [businesses, setBusinesses] = useState<ScheduleCBusiness[]>([]);
  const [profileBusinesses, setProfileBusinesses] = useState<ProfileBusinessSource[]>([]);
  const [rentalProperties, setRentalProperties] = useState<RentalPropertySource[]>([]);
  const [informationReturns, setInformationReturns] = useState<InformationReturnSource[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [sourceCrosswalk, setSourceCrosswalk] = useState<SourceCrosswalkRow[]>([]);
  const [sourceDocumentId, setSourceDocumentId] = useState('');
  const [attestsComplete, setAttestsComplete] = useState(false);
  const [reviewOutcome, setReviewOutcome] = useState('not_reported');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [documentRows, response] = await Promise.all([
        readAllDocuments(),
        fetch(`/api/tax-accuracy/federal-return/business-tip-inventory?taxYear=${taxYear}`, { cache: 'no-store' }),
      ]);
      const payload = await response.json().catch(() => null) as InventoryResponse | null;
      if (!response.ok || !payload || !Array.isArray(payload.currentScheduleCBusinesses)) {
        throw new Error('The saved business activity inventory could not be loaded.');
      }
      setDocuments(documentRows);
      setBusinesses([...payload.currentScheduleCBusinesses]);
      setAttestsComplete(false);
      const currentProfileSources = payload.currentProfileSources ?? { businessProfiles: [], rentalProperties: [], informationReturns: [] };
      setProfileBusinesses([...currentProfileSources.businessProfiles]);
      setRentalProperties([...currentProfileSources.rentalProperties]);
      setInformationReturns([...currentProfileSources.informationReturns]);
      setReviewOutcome(payload.inventory?.reviewOutcome ?? 'not_reported');
      const savedActivities = payload.inventory?.activityInventory?.activities ?? [];
      const currentBusinessesById = new Map(payload.currentScheduleCBusinesses.map((business) => [business.id, business]));
      const mappedActivities = savedActivities.map((activity) => ({
        key: crypto.randomUUID(),
        activityId: activity.activityId ?? crypto.randomUUID(),
        kind: activity.kind,
        businessRecordId: activity.businessRecordId,
        businessRecordUpdatedAt: activity.businessRecordId ? currentBusinessesById.get(activity.businessRecordId)?.updatedAt ?? activity.businessRecordUpdatedAt ?? null : null,
        activityName: activity.businessRecordId ? currentBusinessesById.get(activity.businessRecordId)?.businessName ?? activity.activityName : activity.activityName,
        recipient: activity.businessRecordId ? currentBusinessesById.get(activity.businessRecordId)?.recipient ?? activity.recipient : activity.recipient,
        tipAmount: dollarsFromCents(activity.reportedTipIncomeCents),
      }));
      setActivities(mappedActivities);
      const savedCrosswalk = payload.inventory?.activityInventory?.sourceRecordCrosswalk ?? [];
      const savedByIdentity = new Map(savedCrosswalk.map((record) => [`${record.sourceTable}:${record.sourceRecordId}`, record]));
      const reconciliations: SourceCrosswalkRow[] = [
        ...currentProfileSources.businessProfiles.map((record) => ({
          sourceTable: 'business_profiles' as const,
          sourceRecordId: record.id,
          sourceUpdatedAt: record.updatedAt,
        })),
        ...currentProfileSources.rentalProperties.map((record) => ({
          sourceTable: 'rental_properties' as const,
          sourceRecordId: record.id,
          sourceUpdatedAt: record.updatedAt,
        })),
        ...currentProfileSources.informationReturns.map((record) => ({
          sourceTable: 'tax_1099_forms' as const,
          sourceRecordId: record.id,
          sourceUpdatedAt: record.updatedAt,
        })),
      ].map((record) => {
        const saved = savedByIdentity.get(`${record.sourceTable}:${record.sourceRecordId}`);
        return {
          ...record,
          disposition: saved?.disposition ?? 'unresolved',
          activityId: saved?.activityId && mappedActivities.some((activity) => activity.activityId === saved.activityId) ? saved.activityId : null,
          reason: saved?.reason ?? '',
        };
      });
      setSourceCrosswalk(reconciliations);
      if (payload.inventory?.activityInventory?.activities) {
        setSourceDocumentId(payload.inventory.sourceDocumentId);
      } else {
        setSourceDocumentId('');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The business activity inventory could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  function addActivity(kind: ActivityKind = 'schedule_e_rental') {
    setActivities((current) => [...current, {
      key: crypto.randomUUID(),
      activityId: crypto.randomUUID(),
      kind,
      businessRecordId: null,
      businessRecordUpdatedAt: null,
      activityName: '',
      recipient: 'unresolved',
      tipAmount: '',
    }]);
  }

  function addCrosswalkActivity(source: SourceCrosswalkRow, suggestedName: string) {
    const activityId = crypto.randomUUID();
    setActivities((current) => [...current, {
      key: crypto.randomUUID(),
      activityId,
      kind: '',
      businessRecordId: null,
      businessRecordUpdatedAt: null,
      activityName: suggestedName,
      recipient: 'unresolved',
      tipAmount: '',
    }]);
    setSourceCrosswalk((current) => current.map((row) => row.sourceTable === source.sourceTable && row.sourceRecordId === source.sourceRecordId
      ? { ...row, disposition: 'represented', activityId, reason: '' }
      : row));
  }

  function updateSourceCrosswalk(sourceTable: SourceTable, sourceRecordId: string, patch: Partial<SourceCrosswalkRow>) {
    setSourceCrosswalk((current) => current.map((row) => row.sourceTable === sourceTable && row.sourceRecordId === sourceRecordId
      ? { ...row, ...patch }
      : row));
  }

  function updateActivity(key: string, patch: Partial<Activity>) {
    setActivities((current) => current.map((activity) => activity.key === key ? { ...activity, ...patch } : activity));
  }

  async function save() {
    if (!sourceDocumentId) {
      setError('Choose the private inventory document that supports this activity list.');
      return;
    }
    if (!attestsComplete) {
      setError('Confirm the complete-inventory attestation before saving.');
      return;
    }
    if (sourceCrosswalk.some((record) => record.disposition === 'unresolved'
      || record.disposition === 'represented' && !record.activityId
      || record.disposition === 'not_applicable' && !record.reason.trim())) {
      setError('Reconcile each saved business-profile, rental-property, and Form 1099 row to an activity, or explain why that specific saved record does not apply to this tax year.');
      return;
    }
    const normalized = activities.map((activity) => ({
      activityId: activity.activityId,
      kind: activity.kind,
      businessRecordId: activity.kind === 'schedule_c' ? activity.businessRecordId : null,
      businessRecordUpdatedAt: activity.kind === 'schedule_c' ? activity.businessRecordUpdatedAt : null,
      activityName: activity.activityName.trim(),
      recipient: activity.recipient,
      reportedTipIncomeCents: taxYear === 2024 ? null : centsFromDollars(activity.tipAmount),
    }));
    if (normalized.some((activity) => !activity.kind || !activity.activityName
      || (activity.kind === 'schedule_c' && !activity.businessRecordId)
      || typeof activity.reportedTipIncomeCents === 'number' && !Number.isSafeInteger(activity.reportedTipIncomeCents))) {
      setError(taxYear === 2024
        ? 'Complete every activity name and Schedule C selection.'
        : 'Complete every activity name and Schedule C selection. Use a blank tip amount only when unresolved, or enter 0.00 for an explicit zero.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/tax-accuracy/federal-return/business-tip-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taxYear,
        schemaVersion: 'business-tip-inventory-v3',
        sourceDocumentId,
        attestsCompleteInventory: true,
        activities: normalized,
        sourceRecordCrosswalk: sourceCrosswalk.map((record) => ({
          sourceTable: record.sourceTable,
          sourceRecordId: record.sourceRecordId,
          sourceUpdatedAt: record.sourceUpdatedAt,
          disposition: record.disposition,
          activityId: record.disposition === 'represented' ? record.activityId : null,
          reason: record.disposition === 'not_applicable' ? record.reason.trim() : null,
        })),
      }),
      });
      const payload = await response.json().catch(() => null) as Record<string, unknown> | null;
      if (!response.ok || !payload || payload.saved !== true || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) {
        const message = payload && typeof payload.error === 'string' ? payload.error : 'The business activity inventory could not be saved.';
        throw new Error(message);
      }
      setAttestsComplete(false);
      setNotice(taxYear === 2024
        ? '2024 activity inventory saved for independent source review. No tip deduction applies to 2024, and this does not affect a tax calculation.'
        : 'Inventory snapshot saved for independent source review. It does not affect a tax calculation.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The business activity inventory could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  const selectedDocument = documents.find((document) => document.id === sourceDocumentId);
  return (
    <div className="rounded-xl border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{taxYear} business activity inventory{taxYear === 2024 ? '' : ' and tip-source inventory'}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {taxYear === 2024
              ? 'List every Schedule C, E, and F activity and reconcile each saved business, rental, and Form 1099 source. Tip amounts are not collected because section 224 does not apply to 2024.'
              : 'List every Schedule C, E, and F activity, including activities with no tips. Reported tip amounts remain unverified facts.'}
            {taxYear === 2026 ? ' This is draft-year intake only.' : ''}
          </p>
        </div>
        <span className="rounded-full border px-2.5 py-1 text-xs font-medium">{reviewOutcome.replaceAll('_', ' ')}</span>
      </div>

      {loading ? <p role="status" className="mt-4 text-sm text-muted-foreground">Loading inventory and private documents…</p> : (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div className="space-y-2">
              <Label htmlFor={documentSelectId}>Inventory source document</Label>
              <select id={documentSelectId} value={sourceDocumentId} onChange={(event) => setSourceDocumentId(event.target.value)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
                <option value="">Choose a private document</option>
                {documents.map((document) => <option key={document.id} value={document.id}>{document.file_name} · {document.created_at.slice(0, 10)}</option>)}
              </select>
            </div>
            <Link href="/documents" className="text-sm underline">Upload or view documents</Link>
          </div>
          {selectedDocument && <p className="mt-2 text-xs text-muted-foreground">Selected: {selectedDocument.file_name}. The server checks its current checksum before saving.</p>}
          {documents.length === 0 && <p className="mt-2 text-xs text-muted-foreground">Upload a complete business activity inventory source workpaper in Documents, then return here.</p>}
          {reviewOutcome === 'stale' && <p role="status" className="mt-2 rounded-md border border-amber-500/40 p-3 text-sm text-muted-foreground">The saved source document or a linked Schedule C, business-profile, or rental row changed after this inventory was recorded. Review the current saved rows below, confirm the activity list and source workpaper, then save a new version.</p>}

          <section className="mt-5 space-y-3 rounded-lg border p-3" aria-labelledby="business-tip-profile-crosswalk-title">
            <div>
              <h4 id="business-tip-profile-crosswalk-title" className="font-medium">Reconcile saved business, rental, and Form 1099 records</h4>
              <p className="mt-1 text-xs text-muted-foreground">
                Every saved business profile, rental property, and current Form 1099 for this tax-year profile must be linked to a listed activity or marked not applicable with a reason. Records are never merged automatically; inactive rentals and disputed 1099 duplicates still need a disposition.
              </p>
            </div>
            {sourceCrosswalk.length === 0 ? (
              <p className="text-sm text-muted-foreground">No saved business-profile, rental-property, or Form 1099 rows are currently attached to this tax-year profile.</p>
            ) : sourceCrosswalk.map((source) => {
              const businessSource = source.sourceTable === 'business_profiles'
                ? profileBusinesses.find((item) => item.id === source.sourceRecordId)
                : null;
              const rentalSource = source.sourceTable === 'rental_properties'
                ? rentalProperties.find((item) => item.id === source.sourceRecordId)
                : null;
              const informationReturn = source.sourceTable === 'tax_1099_forms'
                ? informationReturns.find((item) => item.id === source.sourceRecordId)
                : null;
              const label = businessSource?.businessName ?? rentalSource?.description ?? informationReturn?.payerName ?? 'Saved record';
              const detail = businessSource
                ? [businessSource.businessActivity, businessSource.occupation, businessSource.isFarmer ? 'farmer flag' : null, businessSource.isFisherman ? 'fisherman flag' : null, businessSource.isAirbnbHost ? 'Airbnb host flag' : null, businessSource.startDate ? `starts ${businessSource.startDate}` : null, businessSource.endDate ? `ends ${businessSource.endDate}` : null].filter(Boolean).join(' · ')
                : rentalSource ? `${rentalSource.propertyType.replaceAll('_', ' ')} · ${rentalSource.isActive ? 'marked active' : 'marked inactive'}`
                  : informationReturn ? `${informationReturn.formType.replaceAll('_', ' ')} · ${informationReturn.recipient} · ${informationReturn.reportingStatus.replaceAll('_', ' ')}` : '';
              const selectorValue = source.disposition === 'represented' ? source.activityId ?? '' : source.disposition === 'not_applicable' ? '__not_applicable' : '';
              return (
                <div key={`${source.sourceTable}:${source.sourceRecordId}`} className="grid gap-3 rounded-md bg-muted/25 p-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{label}</p>
                    <p className="text-xs text-muted-foreground">{sourceTableLabels[source.sourceTable]} · record {source.sourceRecordId}</p>
                    {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`business-tip-crosswalk-${source.sourceRecordId}`}>How does this saved record relate to the inventory?</Label>
                    <select
                      id={`business-tip-crosswalk-${source.sourceRecordId}`}
                      value={selectorValue}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value === '__add_activity') {
                          addCrosswalkActivity(source, label);
                        } else if (value === '__not_applicable') {
                          updateSourceCrosswalk(source.sourceTable, source.sourceRecordId, { disposition: 'not_applicable', activityId: null, reason: '' });
                        } else if (value) {
                          updateSourceCrosswalk(source.sourceTable, source.sourceRecordId, { disposition: 'represented', activityId: value, reason: '' });
                        } else {
                          updateSourceCrosswalk(source.sourceTable, source.sourceRecordId, { disposition: 'unresolved', activityId: null, reason: '' });
                        }
                      }}
                      className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="">Choose an explicit disposition</option>
                      <option value="__add_activity">Add a separate activity, then classify it</option>
                      {activities.map((activity) => <option key={activity.activityId} value={activity.activityId}>{activity.kind ? activityLabels[activity.kind] : 'Choose activity type'} · {activity.activityName || 'Unnamed activity'}</option>)}
                      <option value="__not_applicable">Not applicable for this tax year</option>
                    </select>
                    {source.disposition === 'not_applicable' && (
                      <div className="space-y-1">
                        <Label htmlFor={`business-tip-crosswalk-reason-${source.sourceRecordId}`}>Reason this saved record does not apply</Label>
                        <Input id={`business-tip-crosswalk-reason-${source.sourceRecordId}`} maxLength={500} value={source.reason} onChange={(event) => updateSourceCrosswalk(source.sourceTable, source.sourceRecordId, { reason: event.target.value })} placeholder="Explain why this record is outside the tax-year activity inventory" />
                      </div>
                    )}
                    {source.disposition === 'unresolved' && <p className="text-xs text-destructive">This record still needs an explicit disposition.</p>}
                  </div>
                </div>
              );
            })}
          </section>

          <div className="mt-5 space-y-3">
            {activities.map((activity, index) => {
              const usedBusinessIds = new Set(activities.filter((item) => item.kind === 'schedule_c' && item.key !== activity.key).map((item) => item.businessRecordId));
              return (
                <div key={activity.key} className="grid gap-3 rounded-lg border border-border/70 bg-muted/15 p-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor={`business-tip-kind-${activity.key}`}>Activity type</Label>
                    <select id={`business-tip-kind-${activity.key}`} value={activity.kind} onChange={(event) => {
                      const kind = event.target.value as EditableActivityKind;
                      updateActivity(activity.key, { kind, businessRecordId: null, businessRecordUpdatedAt: null, activityName: activity.kind ? '' : activity.activityName, recipient: 'unresolved' });
                    }} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                      <option value="">Choose activity type</option>
                      {Object.entries(activityLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </div>
                  {activity.kind === 'schedule_c' ? (
                    <div className="space-y-2">
                      <Label htmlFor={`business-tip-business-${activity.key}`}>Saved Schedule C business</Label>
                      <select id={`business-tip-business-${activity.key}`} value={activity.businessRecordId ?? ''} onChange={(event) => {
                        const business = businesses.find((item) => item.id === event.target.value);
                        updateActivity(activity.key, {
                          businessRecordId: business?.id ?? null,
                          businessRecordUpdatedAt: business?.updatedAt ?? null,
                          activityName: business?.businessName ?? '',
                          recipient: business?.recipient ?? 'unresolved',
                        });
                      }} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                        <option value="">Choose a saved business</option>
                        {businesses.filter((business) => !usedBusinessIds.has(business.id) || business.id === activity.businessRecordId).map((business) => (
                          <option key={business.id} value={business.id}>{business.businessName} · {business.recipient}</option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <Label htmlFor={`business-tip-name-${activity.key}`}>Activity name</Label>
                      <Input id={`business-tip-name-${activity.key}`} maxLength={255} value={activity.activityName} onChange={(event) => updateActivity(activity.key, { activityName: event.target.value })} placeholder="Property, farm, or activity name" />
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor={`business-tip-recipient-${activity.key}`}>Taxpayer recipient</Label>
                    <select id={`business-tip-recipient-${activity.key}`} value={activity.recipient} disabled={activity.kind === 'schedule_c'} onChange={(event) => updateActivity(activity.key, { recipient: event.target.value as Recipient })} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-70">
                      <option value="primary">Taxpayer</option><option value="spouse">Spouse</option><option value="unresolved">Unresolved</option>
                    </select>
                  </div>
                  {taxYear === 2024 ? (
                    <p className="text-xs text-muted-foreground">Tip amount: not applicable for 2024.</p>
                  ) : (
                    <div className="space-y-2">
                      <Label htmlFor={`business-tip-amount-${activity.key}`}>Reported tip income ($)</Label>
                      <Input id={`business-tip-amount-${activity.key}`} inputMode="decimal" value={activity.tipAmount} onChange={(event) => updateActivity(activity.key, { tipAmount: event.target.value })} placeholder="Blank means unresolved; enter 0.00 for zero" />
                    </div>
                  )}
                  <div className="flex justify-end sm:col-span-2">
                    <Button type="button" variant="outline" size="sm" onClick={() => {
                      setActivities((current) => current.filter((item) => item.key !== activity.key));
                      setSourceCrosswalk((current) => current.map((source) => source.activityId === activity.activityId
                        ? { ...source, disposition: 'unresolved', activityId: null, reason: '' }
                        : source));
                    }} aria-label={`Remove activity ${index + 1}`}>Remove activity</Button>
                  </div>
                </div>
              );
            })}
            {activities.length === 0 && <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">No activities listed yet. Add each Schedule C/E/F activity, or leave the list empty only if you are attesting that none applies.</p>}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => addActivity('schedule_c')} disabled={businesses.every((business) => activities.some((activity) => activity.businessRecordId === business.id))}>Add Schedule C business</Button>
            <Button type="button" variant="outline" onClick={() => addActivity('schedule_f')}>Add Schedule F farm activity</Button>
            <Button type="button" variant="outline" onClick={() => addActivity('schedule_e_rental')}>Add Schedule E or other activity</Button>
          </div>

          <label className="mt-5 flex items-start gap-3 rounded-md border p-3 text-sm">
            <input type="checkbox" checked={attestsComplete} onChange={(event) => setAttestsComplete(event.target.checked)} className="mt-0.5 size-4" />
            <span>{taxYear === 2024
              ? 'I attest that this list includes every activity reported or required for this tax year across Schedules C, E, and F, and that I reconciled the listed business-profile, rental-property, and Form 1099 records against the source document.'
              : 'I attest that this list includes every activity reported or required for this tax year across Schedules C, E, and F, including activities with zero or unresolved tips, and that I checked all related information returns and tip records.'}</span>
          </label>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button type="button" onClick={() => void save()} disabled={saving || loading || !attestsComplete || !sourceDocumentId}>{saving ? 'Saving snapshot…' : 'Save inventory snapshot'}</Button>
            <Button type="button" variant="ghost" onClick={() => void load()} disabled={saving || loading}>Refresh</Button>
            <span className="text-xs text-muted-foreground">Each save creates an immutable version. Independent review and source completeness remain open.</span>
          </div>
        </>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="mt-3 text-sm text-muted-foreground">{notice}</p>}
      <p className="mt-4 border-t pt-3 text-xs text-muted-foreground">This record is not a tax calculation. A reviewer match checks this submitted list against its linked document only; it cannot confirm that an activity or source was omitted. {taxYear === 2024 ? 'No section 224 tip deduction applies.' : taxYear === 2026 ? '2026 remains draft-only.' : '2025 uses final forms.'}</p>
    </div>
  );
}
