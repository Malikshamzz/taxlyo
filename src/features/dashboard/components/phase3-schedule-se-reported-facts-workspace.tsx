'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type {
  ScheduleSEReportedFacts,
  ScheduleSETaxYear,
} from '@/engines/tax/accuracy/phase3-schedule-se-reported-facts-contract';

type Recipient = 'primary' | 'spouse' | 'unresolved';
type LineStatus = 'reported' | 'blank' | 'skipped' | 'unresolved';
type LineDraft = { readonly status: LineStatus; readonly amountDollars: number | null };
type FactsDraft = Omit<ScheduleSEReportedFacts, 'reportedLineAmounts'> & { readonly reportedLineAmounts: Record<string, LineDraft> };

interface DocumentOption { readonly id: string; readonly fileName: string }
interface Statement {
  readonly id: string;
  readonly sequence: number;
  readonly recipient: Recipient;
  readonly facts: ScheduleSEReportedFacts | null;
  readonly sourceDocumentId: string;
  readonly sourceDocumentName: string | null;
  readonly sourcePageStart: number;
  readonly sourcePageEnd: number;
  readonly sourceBytesCurrent: boolean;
  readonly currentReview: boolean;
  readonly reviewOutcome: string;
}
interface WorkspaceResponse {
  readonly taxYear: ScheduleSETaxYear;
  readonly sourceState: 'final_form' | 'draft_only';
  readonly authority: { readonly formUrl: string; readonly instructionsUrl: string };
  readonly lineCatalog: {
    readonly amountLines: readonly string[];
    readonly printedLine7WageBaseDollars: number;
    readonly printedLine14OptionalMethodLimitDollars: number;
  };
  readonly statements: readonly Statement[];
  readonly documents: readonly DocumentOption[];
  readonly blockers: readonly string[];
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

const lineLabels: Readonly<Record<string, string>> = {
  '1a': 'Net farm profit or loss',
  '1b': 'Conservation Reserve Program payments',
  '2': 'Net nonfarm profit or loss',
  '3': 'Combined income',
  '4a': 'Net earnings before optional methods',
  '4b': 'Optional method amount',
  '4c': 'Net earnings after optional methods',
  '5a': 'Church employee income',
  '5b': 'Church employee net earnings',
  '6': 'Total net earnings',
  '8a': 'Social Security wages, tips, and RRTA compensation',
  '8b': 'Form 4137 wages',
  '8c': 'Form 8919 wages',
  '8d': 'Total Social Security wages',
  '9': 'Remaining Social Security wage base',
  '10': 'Social Security portion',
  '11': 'Medicare portion',
  '12': 'Self-employment tax',
  '13': 'Deduction for one-half of SE tax',
  '15': 'Farm optional method earnings',
  '16': 'Remaining optional method limit',
  '17': 'Nonfarm optional method earnings',
};

function blankFacts(taxYear: ScheduleSETaxYear, recipient: Recipient): FactsDraft {
  const lines = ['1a','1b','2','3','4a','4b','4c','5a','5b','6','8a','8b','8c','8d','9','10','11','12','13','15','16','17'];
  return {
    schemaVersion: 'schedule-se-reported-facts-v1',
    taxYear,
    recipient,
    form4361Exception: 'unresolved',
    farmOptionalMethod: 'unresolved',
    nonfarmOptionalMethod: 'unresolved',
    reportedLineAmounts: Object.fromEntries(lines.map((line) => [line, { status: 'unresolved', amountDollars: null }])),
  };
}

function factsDraft(facts: ScheduleSEReportedFacts): FactsDraft {
  return { ...facts, reportedLineAmounts: facts.reportedLineAmounts as Record<string, LineDraft> };
}

function selectionClass() {
  return 'h-10 w-full rounded-md border bg-background px-3 text-sm';
}

function lineValue(value: LineDraft): string {
  return value.status === 'reported' && value.amountDollars !== null ? String(value.amountDollars) : '';
}

export function Phase3ScheduleSEReportedFactsWorkspace({ taxYear }: { readonly taxYear: ScheduleSETaxYear }) {
  const [workspace, setWorkspace] = useState<WorkspaceResponse | null>(null);
  const [recipient, setRecipient] = useState<Recipient>('primary');
  const [drafts, setDrafts] = useState<Partial<Record<Recipient, FactsDraft>>>({});
  const [documentIds, setDocumentIds] = useState<Partial<Record<Recipient, string>>>({});
  const [pageStarts, setPageStarts] = useState<Partial<Record<Recipient, string>>>({});
  const [pageEnds, setPageEnds] = useState<Partial<Record<Recipient, string>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/tax-accuracy/federal-return/schedule-se?taxYear=${taxYear}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as WorkspaceResponse | { error?: string } | null;
      if (!response.ok || !payload || !('statements' in payload)) throw new Error(payload && 'error' in payload && payload.error || 'Schedule SE reported facts could not be loaded.');
      setWorkspace(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Schedule SE reported facts could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [taxYear]);

  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  const statement = workspace?.statements.find((item) => item.recipient === recipient);
  const facts = drafts[recipient] ?? (statement?.facts ? factsDraft(statement.facts) : blankFacts(taxYear, recipient));
  const sourceDocumentId = documentIds[recipient] ?? statement?.sourceDocumentId ?? '';
  const sourcePageStart = pageStarts[recipient] ?? String(statement?.sourcePageStart ?? 1);
  const sourcePageEnd = pageEnds[recipient] ?? String(statement?.sourcePageEnd ?? 1);

  function setFacts(next: FactsDraft) {
    setDrafts((current) => ({ ...current, [recipient]: next }));
  }

  function updateLine(line: string, next: LineDraft) {
    setFacts({ ...facts, reportedLineAmounts: { ...facts.reportedLineAmounts, [line]: next } });
  }

  function updateOptionalMethod(method: 'farmOptionalMethod' | 'nonfarmOptionalMethod', value: FactsDraft['farmOptionalMethod']) {
    const line = method === 'farmOptionalMethod' ? '15' : '17';
    const skipLines = method === 'farmOptionalMethod' ? ['1a', '1b'] : ['2'];
    const reportedLineAmounts = { ...facts.reportedLineAmounts };
    if (value === 'elected') {
      for (const skipLine of skipLines) reportedLineAmounts[skipLine] = { status: 'skipped', amountDollars: null };
      reportedLineAmounts[line] = { status: 'reported', amountDollars: reportedLineAmounts[line]?.status === 'reported' ? reportedLineAmounts[line].amountDollars : null };
      reportedLineAmounts['4b'] = { status: 'reported', amountDollars: reportedLineAmounts['4b']?.status === 'reported' ? reportedLineAmounts['4b'].amountDollars : null };
    } else if (value === 'not_elected') {
      for (const skipLine of skipLines) {
        if (reportedLineAmounts[skipLine]?.status === 'skipped') reportedLineAmounts[skipLine] = { status: 'unresolved', amountDollars: null };
      }
      reportedLineAmounts[line] = { status: 'blank', amountDollars: null };
      const other = method === 'farmOptionalMethod' ? facts.nonfarmOptionalMethod : facts.farmOptionalMethod;
      if (other === 'not_elected') reportedLineAmounts['4b'] = { status: 'blank', amountDollars: null };
    }
    setFacts({ ...facts, [method]: value, reportedLineAmounts });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace) return;
    if (!workspace.documents.some((document) => document.id === sourceDocumentId)) {
      setError('Select an uploaded Schedule SE source document.');
      return;
    }
    const missingAmount = Object.entries(facts.reportedLineAmounts).find(([, value]) => value.status === 'reported' && value.amountDollars === null);
    if (missingAmount) {
      setError(`Enter the reported whole-dollar amount for Schedule SE line ${missingAmount[0]}, or mark that line blank, skipped, or unresolved.`);
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch('/api/tax-accuracy/federal-return/schedule-se', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taxYear, sourceDocumentId, sourcePageStart: Number(sourcePageStart), sourcePageEnd: Number(sourcePageEnd), facts }),
      });
      const payload = await response.json().catch(() => null) as { error?: string; saved?: boolean; calculationPermitted?: boolean; verifiedFactCount?: number } | null;
      if (!response.ok || !payload || payload.saved !== true || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) {
        throw new Error(payload?.error || 'The Schedule SE reported facts could not be saved.');
      }
      setNotice('Schedule SE source transcription saved for independent review. It remains outside tax calculations.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Schedule SE reported facts could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  if (loading && !workspace) return <section className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Loading {taxYear} Schedule SE source facts…</section>;

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground shadow-sm" aria-label={`${taxYear} Schedule SE reported facts`}>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Schedule SE source facts · {taxYear}</h2>
        <p className="text-sm text-muted-foreground">Transcribe one filed Schedule SE per return recipient. Amounts and optional-method choices are source-reported facts only; this workspace does not establish eligibility, reconcile source schedules, or calculate tax.</p>
        {workspace?.authority && <p className="text-xs"><a className="underline" href={workspace.authority.formUrl} target="_blank" rel="noreferrer">IRS Schedule SE form</a>{' · '}<a className="underline" href={workspace.authority.instructionsUrl} target="_blank" rel="noreferrer">IRS instructions</a></p>}
        {workspace?.lineCatalog && <p className="text-xs text-muted-foreground">Printed line 7 Social Security wage base: ${workspace.lineCatalog.printedLine7WageBaseDollars.toLocaleString()} · printed line 14 optional-method limit: ${workspace.lineCatalog.printedLine14OptionalMethodLimitDollars.toLocaleString()}.</p>}
      </div>
      {workspace?.sourceState === 'draft_only' && <p className="rounded border border-amber-500/40 bg-amber-500/5 p-2 text-sm">2026 IRS draft · not for filing · calculation disabled</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-green-600/30 bg-green-600/5 p-2 text-sm">{notice}</p>}
      {statement && <p className="text-xs text-muted-foreground">Current {recipient} statement revision {statement.sequence} · review {statement.reviewOutcome} · source bytes {statement.sourceBytesCurrent ? 'current' : 'stale'}.</p>}
      <form className="space-y-4" onSubmit={(event) => { void save(event); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="schedule-se-recipient">Return recipient</Label><select id="schedule-se-recipient" className={selectionClass()} value={recipient} onChange={(event) => { setRecipient(event.target.value as Recipient); setNotice(null); setError(null); }}><option value="primary">Primary taxpayer</option><option value="spouse">Spouse</option><option value="unresolved">Recipient unresolved</option></select></div>
          <div className="space-y-1"><Label htmlFor="schedule-se-source">Filed Schedule SE source</Label><select id="schedule-se-source" className={selectionClass()} value={sourceDocumentId} onChange={(event) => setDocumentIds((current) => ({ ...current, [recipient]: event.target.value }))}><option value="">Select an uploaded document</option>{workspace?.documents.map((document) => <option key={document.id} value={document.id}>{document.fileName}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="schedule-se-source-start">Source first page</Label><Input id="schedule-se-source-start" type="number" min="1" max="300" value={sourcePageStart} onChange={(event) => setPageStarts((current) => ({ ...current, [recipient]: event.target.value }))} /></div>
          <div className="space-y-1"><Label htmlFor="schedule-se-source-end">Source last page</Label><Input id="schedule-se-source-end" type="number" min="1" max="300" value={sourcePageEnd} onChange={(event) => setPageEnds((current) => ({ ...current, [recipient]: event.target.value }))} /></div>
          <div className="space-y-1"><Label htmlFor="schedule-se-4361">Form 4361 exception box A</Label><select id="schedule-se-4361" className={selectionClass()} value={facts.form4361Exception} onChange={(event) => setFacts({ ...facts, form4361Exception: event.target.value as FactsDraft['form4361Exception'] })}><option value="unresolved">Unresolved</option><option value="checked">Checked</option><option value="unchecked">Unchecked</option></select></div>
          <div className="space-y-1"><Label htmlFor="schedule-se-farm-method">Farm optional method reported</Label><select id="schedule-se-farm-method" className={selectionClass()} value={facts.farmOptionalMethod} onChange={(event) => updateOptionalMethod('farmOptionalMethod', event.target.value as FactsDraft['farmOptionalMethod'])}><option value="unresolved">Unresolved</option><option value="not_elected">Not elected</option><option value="elected">Elected</option></select></div>
          <div className="space-y-1"><Label htmlFor="schedule-se-nonfarm-method">Nonfarm optional method reported</Label><select id="schedule-se-nonfarm-method" className={selectionClass()} value={facts.nonfarmOptionalMethod} onChange={(event) => updateOptionalMethod('nonfarmOptionalMethod', event.target.value as FactsDraft['nonfarmOptionalMethod'])}><option value="unresolved">Unresolved</option><option value="not_elected">Not elected</option><option value="elected">Elected</option></select></div>
        </div>
        <div className="space-y-2">
          <h3 className="font-medium">Reported Schedule SE amount lines</h3>
          <p className="text-xs text-muted-foreground">For each line, choose reported, blank, skipped by the form, or unresolved. Whole-dollar line values may be negative where the form permits losses.</p>
          <div className="grid gap-2 lg:grid-cols-2">
            {(workspace?.lineCatalog.amountLines ?? Object.keys(facts.reportedLineAmounts)).map((line) => {
              const value = facts.reportedLineAmounts[line];
              return <div key={line} className="grid items-end gap-2 rounded-md border p-2 sm:grid-cols-[minmax(0,1fr)_minmax(135px,0.8fr)_minmax(115px,0.6fr)]">
                <Label htmlFor={`schedule-se-line-${line}`}>Line {line} · {lineLabels[line] ?? 'Reported amount'}</Label>
                <select aria-label={`Schedule SE line ${line} status`} className={selectionClass()} value={value.status} onChange={(event) => {
                  const status = event.target.value as LineStatus;
                  updateLine(line, status === 'reported'
                    ? { status, amountDollars: value.amountDollars }
                    : { status, amountDollars: null });
                }}>
                  <option value="unresolved">Unresolved</option><option value="reported">Reported</option><option value="blank">Blank</option><option value="skipped">Skipped</option>
                </select>
                <Input id={`schedule-se-line-${line}`} aria-label={`Schedule SE line ${line} amount in dollars`} type="number" step="1" value={lineValue(value)} disabled={value.status !== 'reported'} onChange={(event) => {
                  const text = event.target.value;
                  const amountDollars = /^-?\d+$/.test(text) ? Number(text) : null;
                  updateLine(line, { status: 'reported', amountDollars: amountDollars !== null && Number.isSafeInteger(amountDollars) ? amountDollars : null });
                }} />
              </div>;
            })}
          </div>
        </div>
        <Button type="submit" disabled={saving || loading}>{saving ? 'Saving…' : 'Save Schedule SE source facts'}</Button>
      </form>
    </section>
  );
}
