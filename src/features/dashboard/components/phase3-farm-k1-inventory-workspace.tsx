'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  PHASE3_FARM_K1_INVENTORY_VERSION,
  type FarmPartnershipK1Inventory,
  type FarmPartnershipK1InventoryInput,
  type FarmK1ReportedAmount,
} from '@/engines/tax/accuracy/phase3-farm-partnership-k1-inventory-contract';

type TaxYear = 2024 | 2025 | 2026;
type Entry = FarmPartnershipK1InventoryInput['entries'][number];
type AmountKey = 'box14CodeA' | 'box14CodeB' | 'box14CodeC' | 'box20CodeAQ';
type AmountDraft = { readonly status: 'reported'; readonly amountDollars: number | null }
  | { readonly status: 'blank' | 'unresolved'; readonly amountDollars: null };
type EntryDraft = Omit<Entry, AmountKey> & Record<AmountKey, AmountDraft>;

interface DocumentOption { readonly id: string; readonly fileName: string }
type PersistedFacts = FarmPartnershipK1Inventory;
interface WorkspaceResponse {
  readonly taxYear: TaxYear;
  readonly sourceState: string;
  readonly status: string;
  readonly currentMatch: boolean;
  readonly statement: { readonly id: string; readonly sequence: number; readonly facts: PersistedFacts | null; readonly sourceBytesCurrent: boolean; readonly reviewOutcome: string } | null;
  readonly documents: readonly DocumentOption[];
  readonly blockers: readonly string[];
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

function blankAmount() { return { status: 'unresolved', amountDollars: null } as const; }

function blankEntry(): EntryDraft {
  return {
    entryId: crypto.randomUUID(),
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
    source: { documentId: '', pageStart: 1, pageEnd: 1 },
  };
}

function toInputFacts(facts: PersistedFacts): FarmPartnershipK1InventoryInput {
  return {
    ...facts,
    schemaVersion: PHASE3_FARM_K1_INVENTORY_VERSION,
    coverageSource: {
      documentId: facts.coverageSource.documentId,
      pageStart: facts.coverageSource.pageStart,
      pageEnd: facts.coverageSource.pageEnd,
    },
    entries: facts.entries.map((entry) => ({
      ...entry,
      box20CodeAQ: 'box20CodeAQ' in entry ? entry.box20CodeAQ : blankAmount(),
      source: {
        documentId: entry.source.documentId,
        pageStart: entry.source.pageStart,
        pageEnd: entry.source.pageEnd,
      },
    })),
  };
}

function amountLabel(code: string) {
  return code === 'A' ? 'Net earnings (loss) from self-employment'
    : code === 'B' ? 'Gross farming or fishing income' : 'Gross nonfarm income';
}

export function Phase3FarmK1InventoryWorkspace({ taxYear }: { readonly taxYear: TaxYear }) {
  const [workspace, setWorkspace] = useState<WorkspaceResponse | null>(null);
  const [coverageStatus, setCoverageStatus] = useState<FarmPartnershipK1InventoryInput['coverageStatus']>('unresolved');
  const [coverageDocumentId, setCoverageDocumentId] = useState('');
  const [coveragePageStart, setCoveragePageStart] = useState('1');
  const [coveragePageEnd, setCoveragePageEnd] = useState('1');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draftEntry, setDraftEntry] = useState<EntryDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/tax-accuracy/federal-return/farm-k1-inventory?taxYear=${taxYear}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as WorkspaceResponse | { error?: string } | null;
      if (!response.ok || !payload || !('documents' in payload)) throw new Error(payload && 'error' in payload && payload.error || 'The farm partnership K-1 inventory could not be loaded.');
      setWorkspace(payload);
      if (payload.statement?.facts) {
        const facts = toInputFacts(payload.statement.facts);
        setCoverageStatus(facts.coverageStatus);
        setCoverageDocumentId(facts.coverageSource.documentId);
        setCoveragePageStart(String(facts.coverageSource.pageStart));
        setCoveragePageEnd(String(facts.coverageSource.pageEnd));
        setEntries(facts.entries);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The farm partnership K-1 inventory could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [taxYear]);

  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  function updateEntry(patch: Partial<EntryDraft>) {
    setDraftEntry((current) => current ? { ...current, ...patch } : current);
  }

  function updateAmount(key: AmountKey, amount: AmountDraft) {
    setDraftEntry((current) => current ? { ...current, [key]: amount } : current);
  }

  function addEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draftEntry) return;
    setEntries((current) => [...current, draftEntry as Entry]);
    setDraftEntry(blankEntry());
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch('/api/tax-accuracy/federal-return/farm-k1-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ facts: {
          schemaVersion: PHASE3_FARM_K1_INVENTORY_VERSION,
          taxYear,
          coverageStatus,
          coverageSource: { documentId: coverageDocumentId, pageStart: Number(coveragePageStart), pageEnd: Number(coveragePageEnd) },
          entries,
        } }),
      });
      const payload = await response.json().catch(() => null) as { error?: string; status?: string } | null;
      if (!response.ok) throw new Error(payload?.error || 'The farm partnership K-1 inventory could not be saved.');
      setNotice('A new owner inventory revision was saved. An independent tax reviewer must compare the complete K-1 list and source pages.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The farm partnership K-1 inventory could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <section className="rounded-lg border p-4 text-sm text-muted-foreground" aria-label={`${taxYear} farm K-1 inventory`}>Loading farm partnership K-1 inventory…</section>;

  return (
    <section className="rounded-lg border bg-card p-4 shadow-sm" aria-labelledby="phase3-farm-k1-title">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="phase3-farm-k1-title" className="text-lg font-semibold">Farm partnership Schedule K-1 inventory · {taxYear}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            List every partnership K-1 for the selected return year, including nonfarm K-1s and corrected or final forms. Box 14 codes A, B, and C and box 20 code AQ are transcribed separately; code AQ alone does not determine Schedule SE line 1b eligibility.
          </p>
        </div>
        {workspace?.sourceState === 'draft_only' && <span className="rounded border border-amber-500/40 px-2 py-1 text-xs text-amber-800">2026 IRS draft · not for filing</span>}
      </div>
      {taxYear === 2026 && <p className="mt-2 rounded border border-amber-500/40 bg-amber-500/5 p-2 text-xs text-amber-900">2026 partner instructions are not available. Any box 20 code AQ entry is a provisional source transcription only and cannot support a tax calculation.</p>}

      <div className="mt-3 rounded-md border bg-muted/20 p-3 text-sm">
        <p className="font-medium">Current status: {workspace?.status ?? 'unavailable'}</p>
        <p className="mt-1 text-xs text-muted-foreground">A complete inventory is an owner assertion. Even a current independent transcription match cannot prove that no partnership K-1 was omitted or that a reported loss is deductible.</p>
        {workspace?.statement && <p className="mt-1 text-xs text-muted-foreground">Revision {workspace.statement.sequence} · reviewer status {workspace.statement.reviewOutcome} · source bytes {workspace.statement.sourceBytesCurrent ? 'current' : 'stale'}</p>}
      </div>

      {error && <p role="alert" className="mt-3 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="mt-3 rounded-md border border-green-600/30 bg-green-600/5 p-2 text-sm">{notice}</p>}
      {workspace?.blockers && workspace.blockers.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-muted-foreground">{workspace.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>}

      <form onSubmit={save} className="mt-4 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`k1-coverage-status-${taxYear}`}>Inventory declaration</Label>
            <select id={`k1-coverage-status-${taxYear}`} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={coverageStatus} onChange={(event) => setCoverageStatus(event.target.value as FarmPartnershipK1InventoryInput['coverageStatus'])}>
              <option value="unresolved">Still unresolved</option>
              <option value="complete_with_k1s">I listed every partnership K-1</option>
              <option value="complete_no_k1s">I received no partnership K-1s</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`k1-coverage-document-${taxYear}`}>Whole-inventory coverage document</Label>
            <select id={`k1-coverage-document-${taxYear}`} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={coverageDocumentId} onChange={(event) => setCoverageDocumentId(event.target.value)} required>
              <option value="">Select a source document</option>
              {workspace?.documents.map((document) => <option key={document.id} value={document.id}>{document.fileName}</option>)}
            </select>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor={`k1-coverage-start-${taxYear}`}>Coverage source first page</Label><Input id={`k1-coverage-start-${taxYear}`} type="number" min="1" max="300" value={coveragePageStart} onChange={(event) => setCoveragePageStart(event.target.value)} required /></div>
          <div className="space-y-1"><Label htmlFor={`k1-coverage-end-${taxYear}`}>Coverage source last page</Label><Input id={`k1-coverage-end-${taxYear}`} type="number" min="1" max="300" value={coveragePageEnd} onChange={(event) => setCoveragePageEnd(event.target.value)} required /></div>
        </div>

        <div className="rounded-md border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-medium">Listed partnership K-1 sources ({entries.length})</h3>
            <Button type="button" variant="outline" onClick={() => setDraftEntry(blankEntry())}>Add a K-1</Button>
          </div>
          {entries.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">No partnership K-1 source has been added.</p> : (
            <ol className="mt-3 space-y-2">
              {entries.map((entry, index) => (
                <li key={entry.entryId} className="flex flex-wrap items-center justify-between gap-2 rounded border bg-muted/10 p-2 text-sm">
                  <span>{index + 1}. {entry.partnershipName || 'Unnamed partnership'} · EIN {entry.partnershipEIN || 'unresolved'} · {entry.farmTradeStatus} · box 14 A {entry.box14CodeA.status === 'reported' ? `$${entry.box14CodeA.amountDollars}` : entry.box14CodeA.status} · box 20 AQ {entry.box20CodeAQ.status === 'reported' ? `$${entry.box20CodeAQ.amountDollars}` : entry.box20CodeAQ.status}</span>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEntries((current) => current.filter((candidate) => candidate.entryId !== entry.entryId))}>Remove</Button>
                </li>
              ))}
            </ol>
          )}
        </div>
        <Button type="submit" disabled={saving || !coverageDocumentId || (coverageStatus === 'complete_with_k1s' && entries.length === 0) || (coverageStatus === 'complete_no_k1s' && entries.length > 0)}>{saving ? 'Saving…' : 'Save new inventory revision'}</Button>
        <Button type="button" variant="outline" onClick={() => { void load(); }}>Refresh current status</Button>
      </form>

        {draftEntry && (
          <form className="space-y-3 rounded-md border border-primary/30 p-3" onSubmit={addEntry}>
            <div className="flex items-center justify-between gap-2"><h3 className="font-medium">Add partnership K-1</h3><Button type="button" variant="ghost" onClick={() => setDraftEntry(null)}>Cancel</Button></div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1"><Label htmlFor="farm-k1-name">Partnership name</Label><Input id="farm-k1-name" value={draftEntry.partnershipName} onChange={(event) => updateEntry({ partnershipName: event.target.value })} required /></div>
              <div className="space-y-1"><Label htmlFor="farm-k1-ein">Partnership EIN (9 digits)</Label><Input id="farm-k1-ein" inputMode="numeric" maxLength={9} value={draftEntry.partnershipEIN} onChange={(event) => updateEntry({ partnershipEIN: event.target.value.replace(/\D/g, '').slice(0, 9) })} required /></div>
              <div className="space-y-1"><Label htmlFor="farm-k1-recipient">Partner on this K-1</Label><select id="farm-k1-recipient" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={draftEntry.recipient} onChange={(event) => updateEntry({ recipient: event.target.value as Entry['recipient'] })}><option value="unresolved">Unresolved</option><option value="primary">Primary taxpayer</option><option value="spouse">Spouse</option></select></div>
              <div className="space-y-1"><Label htmlFor="farm-k1-period-start">Partnership tax period start</Label><Input id="farm-k1-period-start" type="date" value={draftEntry.partnershipTaxPeriodStart} onChange={(event) => updateEntry({ partnershipTaxPeriodStart: event.target.value })} required /></div>
              <div className="space-y-1"><Label htmlFor="farm-k1-period-end">Partnership tax period end</Label><Input id="farm-k1-period-end" type="date" value={draftEntry.partnershipTaxPeriodEnd} onChange={(event) => updateEntry({ partnershipTaxPeriodEnd: event.target.value })} required /></div>
              <div className="space-y-1"><Label htmlFor="farm-k1-farm-status">Partnership activity</Label><select id="farm-k1-farm-status" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={draftEntry.farmTradeStatus} onChange={(event) => updateEntry({ farmTradeStatus: event.target.value as Entry['farmTradeStatus'] })}><option value="unresolved">Unresolved</option><option value="farm">Farm</option><option value="nonfarm">Nonfarm</option></select></div>
              <div className="space-y-1"><Label htmlFor="farm-k1-partner-status">Partner status</Label><select id="farm-k1-partner-status" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={draftEntry.partnerStatus} onChange={(event) => updateEntry({ partnerStatus: event.target.value as Entry['partnerStatus'] })}><option value="unresolved">Unresolved</option><option value="general_partner">General partner / LLC manager</option><option value="limited_partner">Limited partner / other LLC member</option><option value="other">Other</option></select></div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draftEntry.finalK1} onChange={(event) => updateEntry({ finalK1: event.target.checked })} /> Final Schedule K-1</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draftEntry.amendedK1} onChange={(event) => updateEntry({ amendedK1: event.target.checked })} /> Amended Schedule K-1</label>
            </div>
            <div className="space-y-2 rounded border p-2">
              <h4 className="text-sm font-medium">Box 14 reported amounts (whole dollars)</h4>
              {(['A', 'B', 'C'] as const).map((code) => {
                const key: AmountKey = code === 'A' ? 'box14CodeA' : code === 'B' ? 'box14CodeB' : 'box14CodeC';
                const amount = draftEntry[key];
                return <div key={code} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_180px] sm:items-end">
                  <p className="text-sm">Code {code}: {amountLabel(code)}</p>
                  <div className="space-y-1"><Label htmlFor={`farm-k1-code-${code}`}>Reported status</Label><select id={`farm-k1-code-${code}`} className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={amount.status} onChange={(event) => {
                    const status = event.target.value as FarmK1ReportedAmount['status'];
                    updateAmount(key, status === 'reported'
                      ? { status, amountDollars: amount.status === 'reported' ? amount.amountDollars : null }
                      : { status, amountDollars: null });
                  }}><option value="unresolved">Unresolved</option><option value="reported">Reported amount</option><option value="blank">Blank on form</option></select></div>
                  {amount.status === 'reported' && <div className="space-y-1"><Label htmlFor={`farm-k1-code-${code}-amount`}>Whole-dollar amount</Label><Input id={`farm-k1-code-${code}-amount`} type="number" step="1" value={amount.amountDollars ?? ''} onChange={(event) => updateAmount(key, { status: 'reported', amountDollars: event.target.value === '' ? null : Number(event.target.value) })} required /></div>}
                </div>;
              })}
            </div>
            <div className="space-y-2 rounded border p-2">
              <h4 className="text-sm font-medium">Box 20, code AQ: CRP payments (whole dollars)</h4>
              <p className="text-xs text-muted-foreground">Transcribe the amount as shown on Schedule K-1. Payment dates and Social Security retirement or disability benefit status at each payment date are not captured here, so this amount cannot determine Schedule SE line 1b.</p>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_180px] sm:items-end">
                <p className="text-sm">Code AQ: Conservation Reserve Program payments</p>
                <div className="space-y-1"><Label htmlFor="farm-k1-code-AQ-status">Reported status</Label><select id="farm-k1-code-AQ-status" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={draftEntry.box20CodeAQ.status} onChange={(event) => {
                  const status = event.target.value as FarmK1ReportedAmount['status'];
                  updateAmount('box20CodeAQ', status === 'reported'
                    ? { status, amountDollars: draftEntry.box20CodeAQ.status === 'reported' ? draftEntry.box20CodeAQ.amountDollars : null }
                    : { status, amountDollars: null });
                }}><option value="unresolved">Unresolved</option><option value="reported">Reported amount</option><option value="blank">Blank on form</option></select></div>
                {draftEntry.box20CodeAQ.status === 'reported' && <div className="space-y-1"><Label htmlFor="farm-k1-code-AQ-amount">Whole-dollar amount</Label><Input id="farm-k1-code-AQ-amount" type="number" min="0" step="1" value={draftEntry.box20CodeAQ.amountDollars ?? ''} onChange={(event) => updateAmount('box20CodeAQ', { status: 'reported', amountDollars: event.target.value === '' ? null : Number(event.target.value) })} required /></div>}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1 sm:col-span-1"><Label htmlFor="farm-k1-document">K-1 source document</Label><select id="farm-k1-document" className="h-10 w-full rounded-md border bg-background px-3 text-sm" value={draftEntry.source.documentId} onChange={(event) => updateEntry({ source: { ...draftEntry.source, documentId: event.target.value } })} required><option value="">Select a source document</option>{workspace?.documents.map((document) => <option key={document.id} value={document.id}>{document.fileName}</option>)}</select></div>
              <div className="space-y-1"><Label htmlFor="farm-k1-page-start">K-1 first page</Label><Input id="farm-k1-page-start" type="number" min="1" max="300" value={draftEntry.source.pageStart} onChange={(event) => updateEntry({ source: { ...draftEntry.source, pageStart: Number(event.target.value) } })} required /></div>
              <div className="space-y-1"><Label htmlFor="farm-k1-page-end">K-1 last page</Label><Input id="farm-k1-page-end" type="number" min="1" max="300" value={draftEntry.source.pageEnd} onChange={(event) => updateEntry({ source: { ...draftEntry.source, pageEnd: Number(event.target.value) } })} required /></div>
            </div>
            <Button type="submit">Add this K-1 to the year inventory</Button>
          </form>
        )}
    </section>
  );
}

