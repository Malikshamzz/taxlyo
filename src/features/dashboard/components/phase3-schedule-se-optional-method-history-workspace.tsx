'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  createScheduleSEOptionalMethodHistoryUnresolvedFacts,
  scheduleSEOptionalMethodHistoryFactsSchema,
  SCHEDULE_SE_HISTORY_FORM_AUTHORITIES,
  SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR,
  type OptionalMethodTargetTaxYear,
  type ScheduleSEHistoryRecipient,
  type ScheduleSEOptionalMethodHistoryFacts,
} from '@/engines/tax/accuracy/phase3-schedule-se-optional-method-history-contract';

type FactsDraft = ScheduleSEOptionalMethodHistoryFacts;
interface DocumentOption { readonly id: string; readonly fileName: string }
interface Statement {
  readonly id: string;
  readonly sequence: number;
  readonly historyTaxYear: number;
  readonly recipient: ScheduleSEHistoryRecipient;
  readonly facts: ScheduleSEOptionalMethodHistoryFacts | null;
  readonly sourceDocumentId: string;
  readonly sourceDocumentName: string | null;
  readonly sourcePageStart: number;
  readonly sourcePageEnd: number;
  readonly sourceBytesCurrent: boolean;
  readonly currentReview: boolean;
  readonly reviewOutcome: string;
}
interface RecipientCoverage {
  readonly recipient: ScheduleSEHistoryRecipient;
  readonly requiredHistoryYearCount: number;
  readonly currentSourceYearCount: number;
  readonly currentIndependentMatchYearCount: number;
  readonly missingHistoryYears: readonly number[];
  readonly staleHistoryYears: readonly number[];
  readonly unreviewedHistoryYears: readonly number[];
  readonly documentedNonfarmOptionalMethodYearsUsedSince1990: number;
  readonly documentedNonfarmOptionalMethodUseTaxYearsSince1990: readonly number[];
  readonly lifetimeNonfarmOptionalMethodUseCount: null;
  readonly priorThreeYearEarningsTest: string;
  readonly priorThreeYears: readonly { readonly taxYear: number; readonly actualNetEarningsCents: number | null; readonly qualifiesAt400: boolean | null }[];
}
interface WorkspaceResponse {
  readonly taxYear: OptionalMethodTargetTaxYear;
  readonly statements: readonly Statement[];
  readonly documents: readonly DocumentOption[];
  readonly coverage: readonly RecipientCoverage[];
  readonly blockers: readonly string[];
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

function emptyFacts(taxYear: OptionalMethodTargetTaxYear, historyTaxYear: number, recipient: ScheduleSEHistoryRecipient): FactsDraft {
  return createScheduleSEOptionalMethodHistoryUnresolvedFacts({
    taxYear, historyTaxYear, recipient,
  }) as FactsDraft;
}

function selectionClass() { return 'h-10 w-full rounded-md border bg-background px-3 text-sm'; }

export function Phase3ScheduleSEOptionalMethodHistoryWorkspace({ taxYear }: { readonly taxYear: OptionalMethodTargetTaxYear }) {
  const [workspace, setWorkspace] = useState<WorkspaceResponse | null>(null);
  const [recipient, setRecipient] = useState<Exclude<ScheduleSEHistoryRecipient, 'unresolved'>>('primary');
  const [historyTaxYear, setHistoryTaxYear] = useState(taxYear - 1);
  const [drafts, setDrafts] = useState<Record<string, FactsDraft>>({});
  const [documentIds, setDocumentIds] = useState<Record<string, string>>({});
  const [pageStarts, setPageStarts] = useState<Record<string, string>>({});
  const [pageEnds, setPageEnds] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/tax-accuracy/federal-return/schedule-se-history?taxYear=${taxYear}`, { cache: 'no-store' });
      const payload = await response.json().catch(() => null) as WorkspaceResponse | { error?: string } | null;
      if (!response.ok || !payload || !('statements' in payload) || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) {
        throw new Error(payload && 'error' in payload && payload.error || 'Schedule SE history could not be loaded.');
      }
      setWorkspace(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Schedule SE history could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [taxYear]);

  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  const key = `${recipient}:${historyTaxYear}`;
  const currentStatement = workspace?.statements.find((row) => row.recipient === recipient && row.historyTaxYear === historyTaxYear);
  const facts = drafts[key] ?? (currentStatement?.facts ? currentStatement.facts as FactsDraft : emptyFacts(taxYear, historyTaxYear, recipient));
  const formAuthority = SCHEDULE_SE_HISTORY_FORM_AUTHORITIES[historyTaxYear];
  const documentId = documentIds[key] ?? currentStatement?.sourceDocumentId ?? '';
  const pageStart = pageStarts[key] ?? String(currentStatement?.sourcePageStart ?? 1);
  const pageEnd = pageEnds[key] ?? String(currentStatement?.sourcePageEnd ?? 1);
  const coverage = workspace?.coverage.find((row) => row.recipient === recipient);
  const yearOptions = useMemo(() => Array.from({ length: taxYear - SCHEDULE_SE_OPTIONAL_METHOD_HISTORY_START_TAX_YEAR }, (_, i) => taxYear - 1 - i), [taxYear]);

  function setFacts(next: FactsDraft) { setDrafts((current) => ({ ...current, [key]: next })); }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspace?.documents.some((document) => document.id === documentId)) { setError('Select the source document for this historical return.'); return; }
    const parsed = scheduleSEOptionalMethodHistoryFactsSchema.safeParse(facts);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Resolve the historical Schedule SE transcription before saving.'); return; }
    if (parsed.data.scheduleSEFiled === 'unresolved') { setError('Specify whether a Schedule SE was filed for this history year.'); return; }
    if (parsed.data.scheduleSEFiled === 'filed' && parsed.data.actualNetEarningsDollars === null) {
      setError(`Enter the actual net earnings amount from historical line ${parsed.data.actualNetEarningsLine}.`);
      return;
    }
    setSaving(true); setError(null); setNotice(null);
    try {
      const response = await fetch('/api/tax-accuracy/federal-return/schedule-se-history', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taxYear, sourceDocumentId: documentId, sourcePageStart: Number(pageStart), sourcePageEnd: Number(pageEnd), facts: parsed.data }),
      });
      const payload = await response.json().catch(() => null) as { error?: string; saved?: boolean; calculationPermitted?: boolean; verifiedFactCount?: number } | null;
      if (!response.ok || !payload || payload.saved !== true || payload.calculationPermitted !== false || payload.verifiedFactCount !== 0) {
        throw new Error(payload?.error || 'Schedule SE history could not be saved.');
      }
      setNotice(`The ${historyTaxYear} history row is saved and awaiting an independent source comparison. It remains outside calculations.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Schedule SE history could not be saved.');
    } finally { setSaving(false); }
  }

  if (loading && !workspace) return <section className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Loading prior-year Schedule SE history…</section>;

  const currentActualEarnings = coverage?.priorThreeYears.find((row) => row.taxYear === historyTaxYear)?.actualNetEarningsCents;
  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground shadow-sm" aria-label={`${taxYear} Schedule SE optional-method history`}>
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">Schedule SE optional-method history · {taxYear}</h2>
        <p className="text-sm text-muted-foreground">This ledger captures prior-year facts for the separate 2-of-3 earnings test and records independently matched nonfarm optional-method use since 1990. Annual source matches confirm transcription only and do not determine election eligibility or feed calculations.</p>
        <p className="text-xs text-muted-foreground">The retained use-history evidence starts in 1990 and reports only independently matched uses since then. The IRS five-use limit is lifetime, so any earlier use remains unresolved. A no-Schedule-SE row must use the complete filed return as its source; it does not establish actual earnings for the $400 test.</p>
        {formAuthority && <p className="text-xs"><a className="underline" href={formAuthority.url} target="_blank" rel="noreferrer">IRS Schedule SE for {historyTaxYear}</a>{' · '}annual retained form SHA-256 {formAuthority.sha256.slice(0, 12)}…</p>}
      </div>
      {taxYear === 2026 && <p className="rounded border border-amber-500/40 bg-amber-500/5 p-2 text-sm">2026 IRS draft · not for filing · calculation disabled</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-green-600/30 bg-green-600/5 p-2 text-sm">{notice}</p>}
      {coverage && <div className="grid gap-3 rounded-md border p-3 text-sm sm:grid-cols-2">
        <p><strong>{recipient}</strong>: {coverage.currentSourceYearCount}/{coverage.requiredHistoryYearCount} history sources current; {coverage.currentIndependentMatchYearCount}/{coverage.requiredHistoryYearCount} independently matched.</p>
        <p>Prior-three-year $400 test: <strong>{coverage.priorThreeYearEarningsTest.replaceAll('_', ' ')}</strong>.</p>
        <p>Documented nonfarm method uses since 1990 (lower bound): {coverage.documentedNonfarmOptionalMethodYearsUsedSince1990} (years: {coverage.documentedNonfarmOptionalMethodUseTaxYearsSince1990.join(', ') || 'none currently matched'}).</p>
        <p>Lifetime five-use count: undetermined because this ledger does not establish use before 1990.</p>
        <p>Current selected year actual earnings observation: {currentActualEarnings == null ? 'unavailable for this year' : `$${(currentActualEarnings / 100).toLocaleString()}`}.</p>
        {(coverage.missingHistoryYears.length > 0 || coverage.staleHistoryYears.length > 0 || coverage.unreviewedHistoryYears.length > 0) && <p className="sm:col-span-2 text-xs text-amber-800">Missing: {coverage.missingHistoryYears.length}; stale: {coverage.staleHistoryYears.length}; not independently matched: {coverage.unreviewedHistoryYears.length}.</p>}
      </div>}
      {currentStatement && <p className="text-xs text-muted-foreground">Current {historyTaxYear} {recipient} revision {currentStatement.sequence} · review {currentStatement.reviewOutcome} · source bytes {currentStatement.sourceBytesCurrent ? 'current' : 'stale'}.</p>}
      <form className="space-y-4" onSubmit={(event) => { void save(event); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><Label htmlFor="se-history-recipient">Return recipient</Label><select id="se-history-recipient" className={selectionClass()} value={recipient} onChange={(event) => { setRecipient(event.target.value as Exclude<ScheduleSEHistoryRecipient, 'unresolved'>); setError(null); setNotice(null); }}><option value="primary">Primary taxpayer</option><option value="spouse">Spouse</option></select></div>
          <div className="space-y-1"><Label htmlFor="se-history-year">Historical tax year</Label><select id="se-history-year" className={selectionClass()} value={historyTaxYear} onChange={(event) => { setHistoryTaxYear(Number(event.target.value)); setError(null); setNotice(null); }}>{yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}</select></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="se-history-source">Complete historical return / Schedule SE source</Label><select id="se-history-source" className={selectionClass()} value={documentId} onChange={(event) => setDocumentIds((current) => ({ ...current, [key]: event.target.value }))}><option value="">Select an uploaded document</option>{workspace?.documents.map((document) => <option key={document.id} value={document.id}>{document.fileName}</option>)}</select></div>
          <div className="space-y-1"><Label htmlFor="se-history-page-start">Source first page</Label><Input id="se-history-page-start" type="number" min="1" max="300" value={pageStart} onChange={(event) => setPageStarts((current) => ({ ...current, [key]: event.target.value }))} /></div>
          <div className="space-y-1"><Label htmlFor="se-history-page-end">Source last page</Label><Input id="se-history-page-end" type="number" min="1" max="300" value={pageEnd} onChange={(event) => setPageEnds((current) => ({ ...current, [key]: event.target.value }))} /></div>
          <div className="space-y-1 sm:col-span-2"><Label htmlFor="se-history-filed">Was Schedule SE filed?</Label><select id="se-history-filed" className={selectionClass()} value={facts.scheduleSEFiled} onChange={(event) => {
            const scheduleSEFiled = event.target.value as FactsDraft['scheduleSEFiled'];
            const isFiled = scheduleSEFiled === 'filed';
            const scheduleSESection = isFiled ? (formAuthority?.formSectionLayout === 'single_long' ? 'single' : facts.scheduleSESection === 'short' ? 'short' : 'long') : 'not_applicable';
            setFacts({
              ...facts,
              scheduleSEFiled,
              sourceCoverage: isFiled ? (facts.sourceCoverage === 'complete_return' ? 'complete_return' : 'schedule_se') : 'complete_return',
              scheduleSESection,
              actualNetEarningsLine: isFiled ? (scheduleSESection === 'short' ? '4' : '4a') : 'not_applicable',
              actualNetEarningsDollars: isFiled ? facts.actualNetEarningsDollars : null,
              line2Status: isFiled ? (facts.line2Status === 'not_applicable' ? 'unresolved' : facts.line2Status) : 'not_applicable',
            });
          }}><option value="unresolved">Unresolved</option><option value="filed">Filed</option><option value="not_filed">Not filed on complete return</option></select></div>
          <div className="space-y-1"><Label htmlFor="se-history-source-coverage">Source coverage</Label><select id="se-history-source-coverage" className={selectionClass()} value={facts.sourceCoverage} disabled={facts.scheduleSEFiled === 'not_filed'} onChange={(event) => setFacts({ ...facts, sourceCoverage: event.target.value as FactsDraft['sourceCoverage'] })}><option value="unresolved">Unresolved</option><option value="schedule_se">Schedule SE pages</option><option value="complete_return">Complete filed return</option></select></div>
          {formAuthority?.formSectionLayout === 'short_and_long' && <div className="space-y-1"><Label htmlFor="se-history-section">Schedule SE section</Label><select id="se-history-section" className={selectionClass()} value={facts.scheduleSESection} disabled={facts.scheduleSEFiled !== 'filed'} onChange={(event) => {
            const scheduleSESection = event.target.value as FactsDraft['scheduleSESection'];
            setFacts({ ...facts, scheduleSESection, actualNetEarningsLine: scheduleSESection === 'short' ? '4' : scheduleSESection === 'long' ? '4a' : 'unresolved', line2Status: scheduleSESection === 'short' && facts.line2Status === 'skipped' ? 'unresolved' : facts.line2Status });
          }}><option value="unresolved">Unresolved</option><option value="short">Short Schedule SE</option><option value="long">Long Schedule SE</option></select></div>}
          {formAuthority?.formSectionLayout === 'single_long' && <div className="space-y-1"><Label htmlFor="se-history-section-single">Schedule SE layout</Label><Input id="se-history-section-single" value="Single Schedule SE form" disabled readOnly /> </div>}
          <div className="space-y-1"><Label htmlFor="se-history-actual-earnings">Actual net earnings from self-employment · line {facts.actualNetEarningsLine === 'unresolved' ? '4 or 4a' : facts.actualNetEarningsLine}</Label><Input id="se-history-actual-earnings" type="number" step="1" value={facts.actualNetEarningsDollars ?? ''} disabled={facts.scheduleSEFiled !== 'filed'} onChange={(event) => {
            const value = event.target.value; const amount = /^-?\d+$/.test(value) ? Number(value) : null;
            setFacts({ ...facts, actualNetEarningsDollars: amount !== null && Number.isSafeInteger(amount) ? amount : null });
          }} /></div>
          <div className="space-y-1"><Label htmlFor="se-history-line2">Schedule SE line 2</Label><select id="se-history-line2" className={selectionClass()} value={facts.line2Status} disabled={facts.scheduleSEFiled !== 'filed'} onChange={(event) => setFacts({ ...facts, line2Status: event.target.value as FactsDraft['line2Status'] })}><option value="unresolved">Unresolved</option><option value="reported">Reported</option><option value="blank">Blank</option>{facts.scheduleSESection !== 'short' && <option value="skipped">Skipped for nonfarm optional method</option>}{facts.scheduleSEFiled !== 'filed' && <option value="not_applicable">Not applicable</option>}</select></div>
          {facts.scheduleSESection === 'short' && <p className="self-end text-xs text-muted-foreground">Short Schedule SE had no optional-method election; line 2 skip is unavailable.</p>}
        </div>
        <p className="text-xs text-muted-foreground">Line 2 skipped means the nonfarm optional method was used. For a year with no Schedule SE, only a complete filed return can support that no method was used, and its actual self-employment earnings remain undetermined here.</p>
        <Button type="submit" disabled={saving || loading}>{saving ? 'Saving…' : `Save ${historyTaxYear} history source`}</Button>
      </form>
    </section>
  );
}
