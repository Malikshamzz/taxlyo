'use client';

import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createSchedule1PartIUnresolvedFacts, type Schedule1PartIReportedFacts, type Schedule1TaxYear } from '@/engines/tax/accuracy/phase3-schedule1-part-i-reported-facts-contract';

type Recipient = 'primary' | 'spouse' | 'unresolved';
type LineStatus = 'reported' | 'blank' | 'unresolved';
type LineDraft =
  | { readonly status: 'reported'; readonly amountDollars: number | null }
  | { readonly status: 'blank' | 'unresolved'; readonly amountDollars: null };
type FactsDraft = Omit<Schedule1PartIReportedFacts, 'reportedLineAmounts' | 'reportedLineAdjustments' | 'form1099KErrorOrPersonalLossAmount' | 'line8zDescriptions' | 'line24zDescriptions'> & {
  readonly reportedLineAmounts: Record<string, LineDraft>;
  readonly reportedLineAdjustments: Record<string, LineDraft>;
  readonly form1099KErrorOrPersonalLossAmount: LineDraft;
  readonly line8zDescriptions: { readonly status: LineStatus; readonly entries: readonly { readonly description: string; readonly amountDollars: number | null }[] };
  readonly line24zDescriptions: { readonly status: LineStatus; readonly entries: readonly { readonly description: string; readonly amountDollars: number | null }[] };
};
interface DocumentOption { readonly id: string; readonly fileName: string }
interface Statement {
  readonly id: string;
  readonly sequence: number;
  readonly recipient: Recipient;
  readonly facts: Schedule1PartIReportedFacts | null;
  readonly sourceDocumentId: string;
  readonly sourceDocumentName: string | null;
  readonly sourcePageStart: number;
  readonly sourcePageEnd: number;
  readonly sourceBytesCurrent: boolean;
  readonly currentReview: boolean;
  readonly reviewOutcome: string;
}
interface WorkspaceResponse {
  readonly taxYear: Schedule1TaxYear;
  readonly sourceState: 'final_form' | 'draft_only';
  readonly authority: { readonly formUrl: string };
  readonly lineCatalog: { readonly amountLines: readonly string[]; readonly adjustmentLines: readonly string[] };
  readonly statements: readonly Statement[];
  readonly documents: readonly DocumentOption[];
  readonly blockers: readonly string[];
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

const labels: Readonly<Record<string, string>> = {
  '1': 'Taxable state and local tax refunds', '2a': 'Alimony received', '3': 'Business income or loss',
  '4': 'Other gains or losses', '5': 'Rental, partnership, S corporation, trust income', '6': 'Farm income or loss',
  '7': 'Unemployment compensation', '8a': 'Net operating loss', '8b': 'Gambling', '8c': 'Cancellation of debt',
  '8d': 'Foreign earned income exclusion', '8e': 'Form 8853 income', '8f': 'Form 8889 income',
  '8g': 'Alaska Permanent Fund dividends', '8h': 'Jury duty pay', '8i': 'Prizes and awards',
  '8j': 'Activity not engaged in for profit', '8k': 'Stock options', '8l': 'Rental of personal property',
  '8m': 'Olympic and Paralympic medals and prize money', '8n': 'Section 951(a) inclusion',
  '8o': 'Section 951A(a) inclusion', '8p': 'Section 461(l) excess business loss adjustment',
  '8q': 'Taxable ABLE distributions', '8r': 'Scholarship and fellowship grants',
  '8s': 'Nontaxable Medicaid waiver amount', '8t': 'Nonqualified deferred compensation',
  '8u': 'Wages earned while incarcerated', '8v': 'Digital assets received as ordinary income',
  '8z': 'Other income total', '9': 'Total other income', '10': 'Additional income total',
};

const adjustmentLabels: Readonly<Record<string, string>> = {
  '11': 'Educator expenses', '12': 'Reservist, performing artist, and fee-basis official expenses',
  '13': 'Health savings account deduction', '14': 'Moving expenses', '15': 'Deductible half of self-employment tax',
  '16': 'Self-employed SEP, SIMPLE, and qualified plans', '17': 'Self-employed health insurance deduction',
  '18': 'Early withdrawal of savings penalty', '19a': 'Alimony paid', '20': 'IRA deduction',
  '21': 'Student loan interest deduction', '23': 'Archer MSA deduction',
  '24a': 'Jury duty pay adjustment', '24b': 'Personal property rental expenses',
  '24c': 'Nontaxable Olympic/Paralympic medal amount', '24d': 'Reforestation amortization/expenses',
  '24e': 'Supplemental unemployment repayment', '24f': 'Section 501(c)(18)(D) pension contributions',
  '24g': 'Chaplain section 403(b) contributions', '24h': 'Qualified discrimination claim fees/costs',
  '24i': 'Qualified IRS informant award fees/costs', '24j': 'Foreign housing deduction',
  '24k': 'Section 67(e) excess deductions', '24z': 'Other adjustments total',
  '25': 'Total other adjustments', '26': 'Total adjustments to income',
};

function blankFacts(taxYear: Schedule1TaxYear, recipient: Recipient): FactsDraft {
  const facts = createSchedule1PartIUnresolvedFacts(taxYear, recipient);
  return {
    ...facts,
    reportedLineAmounts: facts.reportedLineAmounts as Record<string, LineDraft>,
    reportedLineAdjustments: facts.reportedLineAdjustments as Record<string, LineDraft>,
  };
}

function factsDraft(facts: Schedule1PartIReportedFacts): FactsDraft {
  return {
    ...facts,
    reportedLineAmounts: facts.reportedLineAmounts as Record<string, LineDraft>,
    reportedLineAdjustments: facts.reportedLineAdjustments as Record<string, LineDraft>,
    line8zDescriptions: { ...facts.line8zDescriptions, entries: facts.line8zDescriptions.entries.map((entry) => ({ ...entry })) },
    line24zDescriptions: { ...facts.line24zDescriptions, entries: facts.line24zDescriptions.entries.map((entry) => ({ ...entry })) },
  };
}

function selectClass() { return 'h-10 w-full rounded-md border bg-background px-3 text-sm'; }
function lineValue(line: LineDraft): string { return line.status === 'reported' && line.amountDollars !== null ? String(line.amountDollars) : ''; }

export function Phase3Schedule1PartIReportedFactsWorkspace({ taxYear }: { readonly taxYear: Schedule1TaxYear }) {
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
      const response = await fetch(`/api/tax-accuracy/federal-return/schedule1-part-i?taxYear=${taxYear}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as WorkspaceResponse | { error?: string } | null;
      if (!response.ok || !payload || !('statements' in payload)) throw new Error(payload && 'error' in payload && payload.error || 'Schedule 1 Part I source facts could not be loaded.');
      setWorkspace(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Schedule 1 Part I source facts could not be loaded.');
    } finally { setLoading(false); }
  }, [taxYear]);

  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  const statement = workspace?.statements.find((item) => item.recipient === recipient);
  const facts = drafts[recipient] ?? (statement?.facts ? factsDraft(statement.facts) : blankFacts(taxYear, recipient));
  const documentId = documentIds[recipient] ?? statement?.sourceDocumentId ?? '';
  const pageStart = pageStarts[recipient] ?? String(statement?.sourcePageStart ?? 1);
  const pageEnd = pageEnds[recipient] ?? String(statement?.sourcePageEnd ?? 2);

  function updateFacts(next: FactsDraft) { setDrafts((current) => ({ ...current, [recipient]: next })); }
  function updateLine(line: string, value: LineDraft) { updateFacts({ ...facts, reportedLineAmounts: { ...facts.reportedLineAmounts, [line]: value } }); }
  function updateAdjustment(line: string, value: LineDraft) { updateFacts({ ...facts, reportedLineAdjustments: { ...facts.reportedLineAdjustments, [line]: value } }); }
  function updateLine8zDescription(index: number, patch: { readonly description?: string; readonly amountDollars?: number | null }) {
    const entries = facts.line8zDescriptions.entries.map((entry, entryIndex) => entryIndex === index ? { ...entry, ...patch } : entry);
    updateFacts({ ...facts, line8zDescriptions: { status: 'reported', entries } });
  }
  function updateLine24zDescription(index: number, patch: { readonly description?: string; readonly amountDollars?: number | null }) {
    const entries = facts.line24zDescriptions.entries.map((entry, entryIndex) => entryIndex === index ? { ...entry, ...patch } : entry);
    updateFacts({ ...facts, line24zDescriptions: { status: 'reported', entries } });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace) return;
    if (!workspace.documents.some((document) => document.id === documentId)) { setError('Select an uploaded Schedule 1 source document.'); return; }
    if (facts.form1099KErrorOrPersonalLossAmount.status === 'reported' && facts.form1099KErrorOrPersonalLossAmount.amountDollars === null) { setError('Enter the reported nonnegative Form 1099-K header amount or mark that field blank or unresolved.'); return; }
    const missingAmount = Object.entries(facts.reportedLineAmounts).find(([, value]) => value.status === 'reported' && value.amountDollars === null);
    if (missingAmount) { setError(`Enter the reported whole-dollar amount for Schedule 1 line ${missingAmount[0]}, or mark it blank or unresolved.`); return; }
    const missingAdjustment = Object.entries(facts.reportedLineAdjustments).find(([, value]) => value.status === 'reported' && value.amountDollars === null);
    if (missingAdjustment) { setError(`Enter the reported whole-dollar amount for Schedule 1 line ${missingAdjustment[0]}, or mark it blank or unresolved.`); return; }
    if ('repaidOverpayment' in facts.line7UnemploymentRepaymentIndicator && facts.line7UnemploymentRepaymentIndicator.repaidOverpayment.status === 'observed' && facts.line7UnemploymentRepaymentIndicator.repaidOverpayment.checked && facts.reportedLineAmounts['7']?.status !== 'reported') { setError('A checked line 7 unemployment-overpayment box requires the related line 7 amount to be reported.'); return; }
    if (facts.line2bAgreementDate.status === 'reported' && !facts.line2bAgreementDate.date) { setError('Enter the original divorce or separation agreement date, or mark Schedule 1 line 2b blank or unresolved.'); return; }
    if (facts.line8zDescriptions.status === 'reported' && facts.line8zDescriptions.entries.some((entry) => !entry.description.trim() || entry.amountDollars === null)) {
      setError('Enter a type and whole-dollar amount for every reported Schedule 1 line 8z description.'); return;
    }
    if (facts.line24zDescriptions.status === 'reported' && facts.line24zDescriptions.entries.some((entry) => !entry.description.trim() || entry.amountDollars === null)) {
      setError('Enter a type and whole-dollar amount for every reported Schedule 1 line 24z description.'); return;
    }
    setSaving(true); setError(null); setNotice(null);
    try {
      const response = await fetch('/api/tax-accuracy/federal-return/schedule1-part-i', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taxYear, sourceDocumentId: documentId, sourcePageStart: Number(pageStart), sourcePageEnd: Number(pageEnd), facts }),
      });
      const payload = await response.json().catch(() => null) as { error?: string; saved?: boolean; calculationPermitted?: boolean; verifiedFactCount?: number } | null;
      if (!response.ok || !payload || payload.saved !== true || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) throw new Error(payload?.error || 'Schedule 1 Part I facts could not be saved.');
      setNotice('Schedule 1 Part I and Part II source transcription saved for independent review. It remains outside tax calculations.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Schedule 1 Part I facts could not be saved.');
    } finally { setSaving(false); }
  }

  if (loading && !workspace) return <section className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Loading {taxYear} Schedule 1 source facts…</section>;
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground shadow-sm" aria-label={`${taxYear} Schedule 1 Part I reported facts`}>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Schedule 1 source facts · {taxYear}</h2>
        <p className="text-sm text-muted-foreground">Transcribe the Form 1099-K header amount, Part I additional income and Part II adjustments, dates, printed checkboxes, and line 8z/24z descriptions from the Schedule 1. These remain source-reported claims; source completeness, income classification, and tax treatment are not determined here.</p>
        {workspace?.authority && <p className="text-xs"><a className="underline" href={workspace.authority.formUrl} target="_blank" rel="noreferrer">IRS Schedule 1 form</a></p>}
        <p className="text-xs text-muted-foreground">The line 19b SSN value is not collected or stored; only whether the field is reported, blank, or unresolved is recorded. No SSN correctness determination is made.</p>
      </div>
      {workspace?.sourceState === 'draft_only' && <p className="rounded border border-amber-500/40 bg-amber-500/5 p-2 text-sm">2026 IRS draft · not for filing · calculation disabled</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-green-600/30 bg-green-600/5 p-2 text-sm">{notice}</p>}
      {statement && <p className="text-xs text-muted-foreground">Current {recipient} statement revision {statement.sequence} · review {statement.reviewOutcome} · source bytes {statement.sourceBytesCurrent ? 'current' : 'stale'}.</p>}
      <form className="space-y-4" onSubmit={(event) => { void save(event); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="schedule1-part-i-recipient">Return recipient</Label><select id="schedule1-part-i-recipient" className={selectClass()} value={recipient} onChange={(event) => { setRecipient(event.target.value as Recipient); setNotice(null); setError(null); }}><option value="primary">Primary taxpayer</option><option value="spouse">Spouse</option><option value="unresolved">Recipient unresolved</option></select></div>
          <div className="space-y-1"><Label htmlFor="schedule1-part-i-source">Filed Schedule 1 source</Label><select id="schedule1-part-i-source" className={selectClass()} value={documentId} onChange={(event) => setDocumentIds((current) => ({ ...current, [recipient]: event.target.value }))}><option value="">Select an uploaded document</option>{workspace?.documents.map((document) => <option key={document.id} value={document.id}>{document.fileName}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="schedule1-part-i-page-start">Source first page</Label><Input id="schedule1-part-i-page-start" type="number" min="1" max="300" value={pageStart} onChange={(event) => setPageStarts((current) => ({ ...current, [recipient]: event.target.value }))} /></div>
          <div className="space-y-1"><Label htmlFor="schedule1-part-i-page-end">Source last page</Label><Input id="schedule1-part-i-page-end" type="number" min="1" max="300" value={pageEnd} onChange={(event) => setPageEnds((current) => ({ ...current, [recipient]: event.target.value }))} /></div>
        </div>
        <div className="space-y-2 rounded-md border p-3">
          <h3 className="font-medium">Form 1099-K header amount</h3>
          <p className="text-xs text-muted-foreground">Transcribe the amount identified on the Schedule 1 header as reported in error or for personal items sold at a loss. This is a separate header field; it is not added to Schedule 1 line 8 or treated as taxable income here.</p>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(150px,0.5fr)]">
            <div className="space-y-1">
              <Label htmlFor="schedule1-1099k-header-status">Header amount status</Label>
              <select id="schedule1-1099k-header-status" className={selectClass()} value={facts.form1099KErrorOrPersonalLossAmount.status} onChange={(event) => {
                const status = event.target.value as LineStatus;
                updateFacts({ ...facts, form1099KErrorOrPersonalLossAmount: status === 'reported'
                  ? { status, amountDollars: facts.form1099KErrorOrPersonalLossAmount.status === 'reported' ? facts.form1099KErrorOrPersonalLossAmount.amountDollars : null }
                  : { status, amountDollars: null } });
              }}><option value="unresolved">Unresolved</option><option value="reported">Reported</option><option value="blank">Blank</option></select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="schedule1-1099k-header-amount">Header amount in dollars</Label>
              <Input id="schedule1-1099k-header-amount" type="number" min="0" step="1" value={facts.form1099KErrorOrPersonalLossAmount.status === 'reported' ? facts.form1099KErrorOrPersonalLossAmount.amountDollars ?? '' : ''} disabled={facts.form1099KErrorOrPersonalLossAmount.status !== 'reported'} onChange={(event) => {
                const text = event.target.value;
                const amountDollars = /^\d+$/.test(text) ? Number(text) : null;
                updateFacts({ ...facts, form1099KErrorOrPersonalLossAmount: { status: 'reported', amountDollars: amountDollars !== null && Number.isSafeInteger(amountDollars) ? amountDollars : null } });
              }} />
            </div>
          </div>
        </div>
        <div className="space-y-2">
          <h3 className="font-medium">Reported Schedule 1 Part I amount lines</h3>
          <p className="text-xs text-muted-foreground">Mark each amount line reported, blank, or unresolved. Reported values use whole dollars; negative values are preserved as transcribed.</p>
          <div className="grid gap-2 lg:grid-cols-2">
            {(workspace?.lineCatalog.amountLines ?? Object.keys(facts.reportedLineAmounts)).map((line) => {
              const value = facts.reportedLineAmounts[line];
              return <div key={line} className="grid items-end gap-2 rounded-md border p-2 sm:grid-cols-[minmax(0,1fr)_minmax(125px,0.8fr)_minmax(115px,0.6fr)]">
                <Label htmlFor={`schedule1-part-i-line-${line}`}>Line {line} · {labels[line] ?? 'Reported amount'}</Label>
                <select aria-label={`Schedule 1 line ${line} status`} className={selectClass()} value={value.status} onChange={(event) => {
                  const status = event.target.value as LineStatus;
                  updateLine(line, status === 'reported' ? { status, amountDollars: value.amountDollars } : { status, amountDollars: null });
                }}><option value="unresolved">Unresolved</option><option value="reported">Reported</option><option value="blank">Blank</option></select>
                <Input id={`schedule1-part-i-line-${line}`} aria-label={`Schedule 1 line ${line} amount in dollars`} type="number" step="1" value={lineValue(value)} disabled={value.status !== 'reported'} onChange={(event) => {
                  const text = event.target.value;
                  const amountDollars = /^-?\d+$/.test(text) ? Number(text) : null;
                  updateLine(line, { status: 'reported', amountDollars: amountDollars !== null && Number.isSafeInteger(amountDollars) ? amountDollars : null });
                }} />
              </div>;
            })}
          </div>
        </div>
        <div className="space-y-3 rounded-md border p-3">
          <h3 className="font-medium">Additional Schedule 1 Part I fields</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="schedule1-part-i-line-2b-status">Line 2b · original agreement date status</Label>
              <select id="schedule1-part-i-line-2b-status" className={selectClass()} value={facts.line2bAgreementDate.status} onChange={(event) => {
                const status = event.target.value as LineStatus;
                updateFacts({ ...facts, line2bAgreementDate: status === 'reported'
                  ? { status, date: facts.line2bAgreementDate.status === 'reported' ? facts.line2bAgreementDate.date : '' }
                  : { status, date: null } });
              }}><option value="unresolved">Unresolved</option><option value="reported">Date reported</option><option value="blank">Blank</option></select>
              <Input aria-label="Schedule 1 line 2b original agreement date" type="date" value={facts.line2bAgreementDate.status === 'reported' ? facts.line2bAgreementDate.date : ''} disabled={facts.line2bAgreementDate.status !== 'reported'} onChange={(event) => updateFacts({ ...facts, line2bAgreementDate: { status: 'reported', date: event.target.value } })} />
            </div>
            {taxYear === 2024 ? (
              <p className="self-end text-xs text-muted-foreground">The 2024 Schedule 1 line 4 does not print the Form 4797 or Form 4684 check boxes.</p>
            ) : facts.line4FormIndicators.formLayout === 'form_check_boxes_2025_2026' && (
              <div className="space-y-2">
                <p className="text-sm font-medium">Line 4 · Form indicators</p>
                {(['form4797', 'form4684'] as const).map((form) => {
                  const indicator = facts.line4FormIndicators.formLayout === 'form_check_boxes_2025_2026' ? facts.line4FormIndicators[form] : { status: 'unresolved' as const };
                  return <div key={form} className="space-y-1">
                    <Label htmlFor={`schedule1-part-i-${form}`}>{form === 'form4797' ? 'Form 4797' : 'Form 4684'} checkbox</Label>
                    <select id={`schedule1-part-i-${form}`} className={selectClass()} value={indicator.status === 'unresolved' ? 'unresolved' : indicator.checked ? 'checked' : 'not_checked'} onChange={(event) => {
                      const next = event.target.value === 'unresolved' ? { status: 'unresolved' as const } : { status: 'observed' as const, checked: event.target.value === 'checked' };
                      if (facts.line4FormIndicators.formLayout !== 'form_check_boxes_2025_2026') return;
                      updateFacts({ ...facts, line4FormIndicators: { ...facts.line4FormIndicators, [form]: next } });
                    }}><option value="unresolved">Unresolved</option><option value="checked">Checked</option><option value="not_checked">Not checked</option></select>
                  </div>;
                })}
              </div>
            )}
            {taxYear === 2024 ? <p className="self-end text-xs text-muted-foreground">The 2024 Schedule 1 line 7 has no overpayment-repaid checkbox.</p> : 'repaidOverpayment' in facts.line7UnemploymentRepaymentIndicator && <div className="space-y-1">
              <Label htmlFor="schedule1-line7-overpayment-repaid">Line 7 · unemployment overpayment repaid</Label>
              <select id="schedule1-line7-overpayment-repaid" className={selectClass()} value={facts.line7UnemploymentRepaymentIndicator.repaidOverpayment.status === 'unresolved' ? 'unresolved' : facts.line7UnemploymentRepaymentIndicator.repaidOverpayment.checked ? 'checked' : 'not_checked'} onChange={(event) => {
                const next = event.target.value === 'unresolved' ? { status: 'unresolved' as const } : { status: 'observed' as const, checked: event.target.value === 'checked' };
                const current = facts.line7UnemploymentRepaymentIndicator;
                if (!('repaidOverpayment' in current)) return;
                updateFacts({ ...facts, line7UnemploymentRepaymentIndicator: { ...current, repaidOverpayment: next } });
              }}><option value="unresolved">Unresolved</option><option value="checked">Checked</option><option value="not_checked">Not checked</option></select>
              <p className="text-xs text-muted-foreground">If checked, the related line 7 amount must also be transcribed.</p>
            </div>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="schedule1-part-i-line-8z-detail-status">Line 8z · other income type and amount details</Label>
            <select id="schedule1-part-i-line-8z-detail-status" className={selectClass()} value={facts.line8zDescriptions.status} onChange={(event) => {
              const status = event.target.value as LineStatus;
              updateFacts({ ...facts, line8zDescriptions: { status, entries: status === 'reported' ? facts.line8zDescriptions.entries.length ? facts.line8zDescriptions.entries : [{ description: '', amountDollars: null }] : [] } });
            }}><option value="unresolved">Unresolved</option><option value="reported">Descriptions reported</option><option value="blank">No descriptions / blank</option></select>
            {facts.line8zDescriptions.status === 'reported' && <div className="space-y-2">
              {facts.line8zDescriptions.entries.map((entry, index) => <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(130px,0.5fr)_auto]">
                <Input aria-label={`Schedule 1 line 8z description ${index + 1}`} maxLength={240} placeholder="Type of other income" value={entry.description} onChange={(event) => updateLine8zDescription(index, { description: event.target.value })} />
                <Input aria-label={`Schedule 1 line 8z amount ${index + 1} in dollars`} type="number" step="1" value={entry.amountDollars ?? ''} onChange={(event) => {
                  const text = event.target.value;
                  const amountDollars = /^-?\d+$/.test(text) ? Number(text) : null;
                  updateLine8zDescription(index, { amountDollars: amountDollars !== null && Number.isSafeInteger(amountDollars) ? amountDollars : null });
                }} />
                <Button type="button" variant="outline" onClick={() => updateFacts({ ...facts, line8zDescriptions: { status: 'reported', entries: facts.line8zDescriptions.entries.filter((_, entryIndex) => entryIndex !== index) } })}>Remove</Button>
              </div>)}
              <Button type="button" variant="outline" onClick={() => updateFacts({ ...facts, line8zDescriptions: { status: 'reported', entries: [...facts.line8zDescriptions.entries, { description: '', amountDollars: null }] } })}>Add line 8z description</Button>
            </div>}
            <p className="text-xs text-muted-foreground">Details are copied as written on the source. Their tax character is not evaluated here.</p>
          </div>
        </div>
        <div className="space-y-3 rounded-md border p-3">
          <h3 className="font-medium">Reported Schedule 1 Part II adjustment amount lines</h3>
          <p className="text-xs text-muted-foreground">Transcribe line 11–21, 23, 24a–24k, 24z, 25, and 26 as printed. Line 22 is reserved and is not an input. This does not verify eligibility, supporting schedules, or adjustment calculations.</p>
          <div className="grid gap-2 lg:grid-cols-2">
            {(workspace?.lineCatalog.adjustmentLines ?? Object.keys(facts.reportedLineAdjustments)).map((line) => {
              const value = facts.reportedLineAdjustments[line];
              return <div key={line} className="grid items-end gap-2 rounded-md border p-2 sm:grid-cols-[minmax(0,1fr)_minmax(125px,0.8fr)_minmax(115px,0.6fr)]">
                <Label htmlFor={`schedule1-part-ii-line-${line}`}>Line {line} · {adjustmentLabels[line] ?? 'Reported adjustment'}</Label>
                <select aria-label={`Schedule 1 line ${line} status`} className={selectClass()} value={value.status} onChange={(event) => {
                  const status = event.target.value as LineStatus;
                  updateAdjustment(line, status === 'reported' ? { status, amountDollars: value.amountDollars } : { status, amountDollars: null });
                }}><option value="unresolved">Unresolved</option><option value="reported">Reported</option><option value="blank">Blank</option></select>
                <Input id={`schedule1-part-ii-line-${line}`} aria-label={`Schedule 1 line ${line} adjustment amount in dollars`} type="number" step="1" value={lineValue(value)} disabled={value.status !== 'reported'} onChange={(event) => {
                  const text = event.target.value;
                  const amountDollars = /^-?\d+$/.test(text) ? Number(text) : null;
                  updateAdjustment(line, { status: 'reported', amountDollars: amountDollars !== null && Number.isSafeInteger(amountDollars) ? amountDollars : null });
                }} />
              </div>;
            })}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {taxYear === 2024 ? <p className="self-end text-xs text-muted-foreground">The 2024 line 14 has no storage-only checkbox.</p> : 'storageOnly' in facts.line14MovingExpenseIndicator && <div className="space-y-1">
              <Label htmlFor="schedule1-line14-storage-only">Line 14 · {taxYear === 2026 ? 'Armed Forces or intelligence community mover; storage-only checkbox' : 'Armed Forces mover; storage-only checkbox'}</Label>
              <select id="schedule1-line14-storage-only" className={selectClass()} value={facts.line14MovingExpenseIndicator.storageOnly.status === 'unresolved' ? 'unresolved' : facts.line14MovingExpenseIndicator.storageOnly.checked ? 'checked' : 'not_checked'} onChange={(event) => {
                const next = event.target.value === 'unresolved' ? { status: 'unresolved' as const } : { status: 'observed' as const, checked: event.target.value === 'checked' };
                const current = facts.line14MovingExpenseIndicator;
                if (!('storageOnly' in current)) return;
                updateFacts({ ...facts, line14MovingExpenseIndicator: { ...current, storageOnly: next } });
              }}><option value="unresolved">Unresolved</option><option value="checked">Checked</option><option value="not_checked">Not checked</option></select>
            </div>}
            <div className="space-y-1">
              <Label htmlFor="schedule1-line19b-ssn-status">Line 19b · recipient SSN field status (value not stored)</Label>
              <select id="schedule1-line19b-ssn-status" className={selectClass()} value={facts.line19bRecipientSsnStatus.status} onChange={(event) => updateFacts({ ...facts, line19bRecipientSsnStatus: { status: event.target.value as LineStatus } })}>
                <option value="unresolved">Unresolved</option><option value="reported">SSN shown</option><option value="blank">Blank</option>
              </select>
              <p className="text-xs text-muted-foreground">Presence only; the value and its correctness are not captured.</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="schedule1-line19c-date-status">Line 19c · original agreement date status</Label>
              <select id="schedule1-line19c-date-status" className={selectClass()} value={facts.line19cAgreementDate.status} onChange={(event) => {
                const status = event.target.value as LineStatus;
                updateFacts({ ...facts, line19cAgreementDate: status === 'reported'
                  ? { status, date: facts.line19cAgreementDate.status === 'reported' ? facts.line19cAgreementDate.date : '' }
                  : { status, date: null } });
              }}><option value="unresolved">Unresolved</option><option value="reported">Date reported</option><option value="blank">Blank</option></select>
              <Input aria-label="Schedule 1 line 19c original agreement date" type="date" value={facts.line19cAgreementDate.status === 'reported' ? facts.line19cAgreementDate.date : ''} disabled={facts.line19cAgreementDate.status !== 'reported'} onChange={(event) => updateFacts({ ...facts, line19cAgreementDate: { status: 'reported', date: event.target.value } })} />
            </div>
            {taxYear === 2024 ? <p className="self-end text-xs text-muted-foreground">The 2024 line 20 has no MFS lived-apart checkbox.</p> : facts.line20MfsLivedApartIndicator.formLayout === 'mfs_lived_apart_checkbox_2025_2026' && <div className="space-y-1">
              <Label htmlFor="schedule1-line20-lived-apart">Line 20 · MFS lived apart all year</Label>
              <select id="schedule1-line20-lived-apart" className={selectClass()} value={facts.line20MfsLivedApartIndicator.livedApartAllYear.status === 'unresolved' ? 'unresolved' : facts.line20MfsLivedApartIndicator.livedApartAllYear.checked ? 'checked' : 'not_checked'} onChange={(event) => {
                const next = event.target.value === 'unresolved' ? { status: 'unresolved' as const } : { status: 'observed' as const, checked: event.target.value === 'checked' };
                const current = facts.line20MfsLivedApartIndicator;
                updateFacts({ ...facts, line20MfsLivedApartIndicator: current.formLayout === 'mfs_lived_apart_checkbox_2025_2026'
                  ? { ...current, livedApartAllYear: next }
                  : current });
              }}><option value="unresolved">Unresolved</option><option value="checked">Checked</option><option value="not_checked">Not checked</option></select>
            </div>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="schedule1-line24z-detail-status">Line 24z · other adjustment type and amount details</Label>
            <select id="schedule1-line24z-detail-status" className={selectClass()} value={facts.line24zDescriptions.status} onChange={(event) => {
              const status = event.target.value as LineStatus;
              updateFacts({ ...facts, line24zDescriptions: { status, entries: status === 'reported' ? facts.line24zDescriptions.entries.length ? facts.line24zDescriptions.entries : [{ description: '', amountDollars: null }] : [] } });
            }}><option value="unresolved">Unresolved</option><option value="reported">Descriptions reported</option><option value="blank">No descriptions / blank</option></select>
            {facts.line24zDescriptions.status === 'reported' && <div className="space-y-2">
              {facts.line24zDescriptions.entries.map((entry, index) => <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(130px,0.5fr)_auto]">
                <Input aria-label={`Schedule 1 line 24z description ${index + 1}`} maxLength={240} placeholder="Type of other adjustment" value={entry.description} onChange={(event) => updateLine24zDescription(index, { description: event.target.value })} />
                <Input aria-label={`Schedule 1 line 24z amount ${index + 1} in dollars`} type="number" step="1" value={entry.amountDollars ?? ''} onChange={(event) => {
                  const text = event.target.value;
                  const amountDollars = /^-?\d+$/.test(text) ? Number(text) : null;
                  updateLine24zDescription(index, { amountDollars: amountDollars !== null && Number.isSafeInteger(amountDollars) ? amountDollars : null });
                }} />
                <Button type="button" variant="outline" onClick={() => updateFacts({ ...facts, line24zDescriptions: { status: 'reported', entries: facts.line24zDescriptions.entries.filter((_, entryIndex) => entryIndex !== index) } })}>Remove</Button>
              </div>)}
              <Button type="button" variant="outline" onClick={() => updateFacts({ ...facts, line24zDescriptions: { status: 'reported', entries: [...facts.line24zDescriptions.entries, { description: '', amountDollars: null }] } })}>Add line 24z description</Button>
            </div>}
            <p className="text-xs text-muted-foreground">Descriptions are transcribed as shown; adjustment eligibility and tax treatment are not evaluated.</p>
          </div>
        </div>
        <Button type="submit" disabled={saving || loading}>{saving ? 'Saving…' : 'Save Schedule 1 source facts'}</Button>
      </form>
    </section>
  );
}
