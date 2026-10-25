'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { form4137DecemberReportingDeadline } from '@/features/dashboard/utils/form4137-deadline';
import { Phase2Form4137SourceLinks } from '@/features/dashboard/components/phase2-form4137-source-links';
import {
  saveFederalForm4137FactsSchema,
  storedFederalForm4137RecipientFactsSchema,
  type FederalForm4137RecipientFactsBody,
  type StoredFederalForm4137RecipientFactsBody,
} from '@/schemas/federal-form-4137.schemas';

type Recipient = 'primary' | 'spouse';
type YesNo = '' | 'yes' | 'no';
type MonthlyAmountField = 'tipsReceivedByMonthDollars' | 'tipsReportedByMonthDollars';

interface EmployerCoverage {
  readonly recipient: Recipient;
  readonly employerId: string;
}

interface EmployerDraft {
  readonly employerId: string;
  readonly tipsReceivedByMonthDollars: readonly string[];
  readonly tipsReportedByMonthDollars: readonly string[];
  readonly tipsReportedFromPriorYearDecemberByDeadlineDollars: string;
  readonly tipsReportedTimelyByFollowingTaxYearDeadlineDollars: string;
  readonly qualifiedUnreportedTipsDollars: string;
  readonly tippedOccupationIsListed: YesNo;
  readonly tradeOrBusinessIsNotSpecifiedServiceBusiness: YesNo;
  readonly supportingStatementAvailable: YesNo;
  readonly medicareOnlyGovernmentTipsDollars: string;
  readonly adequateRecordsSupportAllocatedTipsBelowBox8: YesNo;
  readonly sourceDocumentReference: string;
}

interface RecipientDraft {
  readonly recipient: Recipient;
  readonly rrtaCompensationDollars: string;
  readonly employers: readonly EmployerDraft[];
}

interface WorkspaceResponse {
  readonly taxYear: number;
  readonly records: readonly unknown[];
  readonly factRecordIds: Partial<Record<Recipient, string>>;
  readonly employers: readonly EmployerCoverage[];
}

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

function centsToDollars(value: number): string {
  const cents = BigInt(value);
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

function dollarsToCents(value: string, label: string): number {
  const normalized = value.trim();
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) throw new Error(`${label}: enter a non-negative amount with no more than two decimal places; use 0 when none applies.`);
  const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`${label}: amount is too large to save safely.`);
  return Number(cents);
}

function choiceFromBoolean(value: boolean): YesNo {
  return value ? 'yes' : 'no';
}

function blankEmployer(employerId: string): EmployerDraft {
  return {
    employerId,
    tipsReceivedByMonthDollars: Array(12).fill(''),
    tipsReportedByMonthDollars: Array(12).fill(''),
    tipsReportedFromPriorYearDecemberByDeadlineDollars: '',
    tipsReportedTimelyByFollowingTaxYearDeadlineDollars: '',
    qualifiedUnreportedTipsDollars: '',
    tippedOccupationIsListed: '',
    tradeOrBusinessIsNotSpecifiedServiceBusiness: '',
    supportingStatementAvailable: '',
    medicareOnlyGovernmentTipsDollars: '',
    adequateRecordsSupportAllocatedTipsBelowBox8: '',
    sourceDocumentReference: '',
  };
}

function employerDraftFromFacts(facts: StoredFederalForm4137RecipientFactsBody['employers'][number]): EmployerDraft {
  return {
    employerId: facts.employerId,
    tipsReceivedByMonthDollars: facts.tipsReceivedByMonthCents.map(centsToDollars),
    tipsReportedByMonthDollars: facts.tipsReportedByMonthCents.map(centsToDollars),
    tipsReportedFromPriorYearDecemberByDeadlineDollars: facts.tipsReportedFromPriorYearDecemberByDeadlineCents === undefined
      ? ''
      : centsToDollars(facts.tipsReportedFromPriorYearDecemberByDeadlineCents),
    tipsReportedTimelyByFollowingTaxYearDeadlineDollars: centsToDollars(facts.tipsReportedTimelyByFollowingTaxYearDeadlineCents),
    qualifiedUnreportedTipsDollars: centsToDollars(facts.qualifiedUnreportedTipsCents),
    tippedOccupationIsListed: choiceFromBoolean(facts.tippedOccupationIsListed),
    tradeOrBusinessIsNotSpecifiedServiceBusiness: choiceFromBoolean(facts.tradeOrBusinessIsNotSpecifiedServiceBusiness),
    supportingStatementAvailable: choiceFromBoolean(facts.supportingStatementAvailable),
    medicareOnlyGovernmentTipsDollars: centsToDollars(facts.medicareOnlyGovernmentTipsCents),
    adequateRecordsSupportAllocatedTipsBelowBox8: choiceFromBoolean(facts.adequateRecordsSupportAllocatedTipsBelowBox8),
    sourceDocumentReference: facts.sourceDocumentReference ?? '',
  };
}

function parseStoredRecords(rows: readonly unknown[]): readonly StoredFederalForm4137RecipientFactsBody[] {
  const records: StoredFederalForm4137RecipientFactsBody[] = [];
  for (const value of rows) {
    const result = storedFederalForm4137RecipientFactsSchema.safeParse(value);
    if (!result.success) throw new Error('Saved Form 4137 facts have an invalid shape. They were not loaded into an editable form.');
    records.push(result.data);
  }
  return records;
}

function buildDrafts(
  coverage: readonly EmployerCoverage[],
  storedRecords: readonly StoredFederalForm4137RecipientFactsBody[],
): { drafts: readonly RecipientDraft[]; staleEmployers: readonly string[] } {
  const drafts: RecipientDraft[] = [];
  const staleEmployers: string[] = [];
  for (const recipient of ['primary', 'spouse'] as const) {
    const currentEmployerIds = coverage
      .filter((row) => row.recipient === recipient)
      .map((row) => row.employerId);
    const stored = storedRecords.find((row) => row.recipient === recipient);
    if (currentEmployerIds.length === 0) {
      for (const oldEmployer of stored?.employers ?? []) staleEmployers.push(oldEmployer.employerId);
      continue;
    }
    const currentSet = new Set(currentEmployerIds);
    for (const oldEmployer of stored?.employers ?? []) {
      if (!currentSet.has(oldEmployer.employerId)) staleEmployers.push(oldEmployer.employerId);
    }
    drafts.push({
      recipient,
      rrtaCompensationDollars: stored ? centsToDollars(stored.rrtaCompensationCents) : '',
      employers: currentEmployerIds.map((employerId) => {
        const savedEmployer = stored?.employers.find((row) => row.employerId === employerId);
        return savedEmployer ? employerDraftFromFacts(savedEmployer) : blankEmployer(employerId);
      }),
    });
  }
  return { drafts, staleEmployers };
}

function toBoolean(value: YesNo, label: string): boolean {
  if (value === 'yes') return true;
  if (value === 'no') return false;
  throw new Error(`${label}: choose Yes or No based on your records. If you cannot determine it, stop and get the fact reviewed.`);
}

function recordsFromDrafts(
  drafts: readonly RecipientDraft[],
  taxYear: 2024 | 2025 | 2026,
): readonly FederalForm4137RecipientFactsBody[] {
  return drafts.map((recipient) => ({
    recipient: recipient.recipient,
    rrtaCompensationCents: dollarsToCents(recipient.rrtaCompensationDollars, `${recipient.recipient} RRTA compensation`),
    dataSource: 'user_entered',
    employers: recipient.employers.map((employer) => ({
      employerId: employer.employerId,
      tipsReceivedByMonthCents: employer.tipsReceivedByMonthDollars.map((amount, month) =>
        dollarsToCents(amount, `${employer.employerId} ${MONTHS[month]} tips received`)),
      tipsReportedByMonthCents: employer.tipsReportedByMonthDollars.map((amount, month) =>
        dollarsToCents(amount, `${employer.employerId} ${MONTHS[month]} tips reported in ${taxYear}`)),
      tipsReportedFromPriorYearDecemberByDeadlineCents: dollarsToCents(
        employer.tipsReportedFromPriorYearDecemberByDeadlineDollars,
        `${employer.employerId} December ${taxYear - 1} tips reported by ${form4137DecemberReportingDeadline(taxYear - 1)}`,
      ),
      tipsReportedTimelyByFollowingTaxYearDeadlineCents: dollarsToCents(
        employer.tipsReportedTimelyByFollowingTaxYearDeadlineDollars,
        `${employer.employerId} December ${taxYear} tips reported by the following-year deadline`,
      ),
      qualifiedUnreportedTipsCents: taxYear === 2025
        || taxYear === 2026
        ? dollarsToCents(employer.qualifiedUnreportedTipsDollars, `${employer.employerId} qualified unreported tips`)
        : 0,
      tippedOccupationIsListed: taxYear === 2025 || taxYear === 2026
        ? toBoolean(employer.tippedOccupationIsListed, `${employer.employerId} listed occupation`)
        : false,
      tradeOrBusinessIsNotSpecifiedServiceBusiness: taxYear === 2025 || taxYear === 2026
        ? toBoolean(employer.tradeOrBusinessIsNotSpecifiedServiceBusiness, `${employer.employerId} business classification`)
        : false,
      supportingStatementAvailable: toBoolean(employer.supportingStatementAvailable, `${employer.employerId} supporting records`),
      medicareOnlyGovernmentTipsCents: dollarsToCents(
        employer.medicareOnlyGovernmentTipsDollars,
        `${employer.employerId} Medicare-only government tips`,
      ),
      adequateRecordsSupportAllocatedTipsBelowBox8: toBoolean(
        employer.adequateRecordsSupportAllocatedTipsBelowBox8,
        `${employer.employerId} allocated-tip record finding`,
      ),
      sourceDocumentReference: employer.sourceDocumentReference.trim() || null,
    })),
  }));
}

async function readWorkspace(taxYear: 2024 | 2025 | 2026): Promise<WorkspaceResponse> {
  const response = await fetch(`/api/tax-accuracy/federal-w2/form-4137?taxYear=${taxYear}`, { cache: 'no-store' });
  const payload = await response.json() as WorkspaceResponse & { error?: string | { message?: string } };
  if (!response.ok) {
    const message = typeof payload.error === 'string' ? payload.error : payload.error?.message;
    throw new Error(message ?? `${taxYear} Form 4137 facts could not be loaded.`);
  }
  if (payload.taxYear !== taxYear || !Array.isArray(payload.records) || !Array.isArray(payload.employers)) {
    throw new Error(`The ${taxYear} Form 4137 response had an invalid shape.`);
  }
  if (payload.factRecordIds === null || typeof payload.factRecordIds !== 'object' || Array.isArray(payload.factRecordIds)) {
    throw new Error('The Form 4137 recipient fact identity map has an invalid shape.');
  }
  const factRecordIds: Partial<Record<Recipient, string>> = {};
  for (const [recipient, id] of Object.entries(payload.factRecordIds as Record<string, unknown>)) {
    if ((recipient !== 'primary' && recipient !== 'spouse') || typeof id !== 'string'
      || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error('The Form 4137 recipient fact identity map has an invalid row identity.');
    }
    factRecordIds[recipient] = id;
  }
  for (const employer of payload.employers) {
    if ((employer.recipient !== 'primary' && employer.recipient !== 'spouse')
      || typeof employer.employerId !== 'string' || employer.employerId.length === 0) {
      throw new Error('The saved W-2 employer list has an invalid shape.');
    }
  }
  return { ...payload, factRecordIds };
}

function moneyInput(
  id: string,
  value: string,
  label: string,
  update: (value: string) => void,
) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label} ($)</Label>
      <Input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(event) => update(event.target.value)}
        required
      />
    </div>
  );
}

function triStateInput(
  id: string,
  value: YesNo,
  label: string,
  update: (value: YesNo) => void,
) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(event) => update(event.target.value as YesNo)}
        required
        className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <option value="">Choose based on your records</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    </div>
  );
}

export function Phase2Form4137Workspace({ taxYear }: { readonly taxYear: 2024 | 2025 | 2026 }) {
  const [coverage, setCoverage] = useState<readonly EmployerCoverage[]>([]);
  const [factRecordIds, setFactRecordIds] = useState<Partial<Record<Recipient, string>>>({});
  const [drafts, setDrafts] = useState<readonly RecipientDraft[]>([]);
  const [staleEmployers, setStaleEmployers] = useState<readonly string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [attested, setAttested] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const priorYearDecemberDeadline = form4137DecemberReportingDeadline(taxYear - 1);
  const followingYearDecemberDeadline = form4137DecemberReportingDeadline(taxYear);
  const form4137SourceUrl = taxYear === 2026
    ? 'https://www.irs.gov/pub/irs-dft/f4137--dft.pdf'
    : `https://www.irs.gov/pub/irs-prior/f4137--${taxYear}.pdf`;

  async function load() {
    const payload = await readWorkspace(taxYear);
    const storedRecords = parseStoredRecords(payload.records);
    const next = buildDrafts(payload.employers, storedRecords);
    setCoverage(payload.employers);
    setFactRecordIds(payload.factRecordIds);
    setDrafts(next.drafts);
    setStaleEmployers(next.staleEmployers);
  }

  useEffect(() => {
    let cancelled = false;
    let requestVersion = 0;
    const fetchWorkspace = () => {
      const version = ++requestVersion;
      setLoading(true);
      setError(null);
      void readWorkspace(taxYear).then((payload) => {
        if (cancelled || version !== requestVersion) return;
        const storedRecords = parseStoredRecords(payload.records);
        const next = buildDrafts(payload.employers, storedRecords);
        setCoverage(payload.employers);
        setFactRecordIds(payload.factRecordIds);
        setDrafts(next.drafts);
        setStaleEmployers(next.staleEmployers);
      }).catch((cause: unknown) => {
        if (!cancelled && version === requestVersion) {
          setError(cause instanceof Error ? cause.message : `${taxYear} Form 4137 facts could not be loaded.`);
        }
      }).finally(() => {
        if (!cancelled && version === requestVersion) setLoading(false);
      });
    };
    const handleW2Updated = () => {
      fetchWorkspace();
    };
    fetchWorkspace();
    window.addEventListener('taxlayer:w2-records-updated', handleW2Updated);
    return () => {
      cancelled = true;
      window.removeEventListener('taxlayer:w2-records-updated', handleW2Updated);
    };
  }, [taxYear]);

  function updateEmployer(
    recipient: Recipient,
    employerId: string,
    update: (employer: EmployerDraft) => EmployerDraft,
  ) {
    setAttested(false);
    setDrafts((previous) => previous.map((record) => record.recipient !== recipient
      ? record
      : { ...record, employers: record.employers.map((employer) => employer.employerId === employerId ? update(employer) : employer) }));
  }

  function updateMonth(
    recipient: Recipient,
    employerId: string,
    field: MonthlyAmountField,
    month: number,
    value: string,
  ) {
    updateEmployer(recipient, employerId, (employer) => ({
      ...employer,
      [field]: employer[field].map((amount, index) => index === month ? value : amount),
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      if (coverage.length === 0) throw new Error(`Add or import a ${taxYear} Form W-2 before entering Form 4137 employer facts.`);
      if (!attested) throw new Error('Confirm that you reviewed each value against your own records before saving.');
      if (staleEmployers.length > 0) {
        throw new Error('Saved Form 4137 facts include employer IDs absent from the current W-2 set. No saved facts were changed; resolve the W-2 correction first.');
      }
      const records = recordsFromDrafts(drafts, taxYear);
      const parsed = saveFederalForm4137FactsSchema.safeParse({ taxYear, records });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Form 4137 facts are incomplete or invalid.');

      const response = await fetch('/api/tax-accuracy/federal-w2/form-4137', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = await response.json() as {
        blockers?: readonly string[];
        error?: string | { message?: string };
      };
      if (!response.ok) {
        const apiError = typeof payload.error === 'string' ? payload.error : payload.error?.message;
        throw new Error(payload.blockers?.join(' ') || apiError || 'Form 4137 facts could not be saved.');
      }
      setNotice(`Saved as taxpayer-entered ${taxYear} facts. Saving does not verify supporting records or permit a tax calculation.`);
      setAttested(false);
      try {
        await load();
      } catch {
        setError('The facts were saved, but the updated record could not be reloaded. Refresh this page to confirm the saved values.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Form 4137 facts could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{taxYear} tip income and Form 4137 facts</CardTitle>
        <CardDescription>
          Enter monthly tips for each current W-2 employer. These reported facts remain review-only; this form does not verify source documents or file a return.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
        {notice && <p role="status" aria-live="polite" className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">{notice}</p>}
        <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          <p className="font-medium">A saved answer is not verified.</p>
          <p className="mt-1 text-muted-foreground">
            Tip amounts, answers, and source references are your reported claims. No verified facts or filing-ready result is produced here. Enter timely December {taxYear - 1} tips reported by {priorYearDecemberDeadline} in the prior-year field below; those amounts are included in both this year&apos;s received and reported totals. Enter timely December {taxYear} tips reported by {followingYearDecemberDeadline} in the following-year field; do not include those in this year&apos;s Form 4137.
          </p>
        </div>
        {taxYear === 2026 && (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
            <p className="font-medium">2026 draft-year review only</p>
            <p className="mt-1 text-muted-foreground">
              The IRS Form 4137 and Schedule 1-A are early-release drafts. Qualified-tip eligibility and the Schedule 1-A deduction are not calculated here. When W-2 box 7 or Form 4137 includes tips, the W-2 tax calculation remains blocked for review; no 2026 return amount is released.
            </p>
          </div>
        )}

        {loading ? (
          <p role="status" className="text-sm text-muted-foreground">Loading your {taxYear} W-2 employers and saved tip facts…</p>
        ) : coverage.length === 0 ? (
          <div className="rounded-md border border-border p-4 text-sm">
            <p>No current {taxYear} W-2 employer record is available for Form 4137.</p>
            <p className="mt-1 text-muted-foreground">A general income source does not contain the required W-2 box facts. The detailed W-2 record entry screen is not available yet, so this form cannot be completed from this profile.</p>
            {staleEmployers.length > 0 && <p role="alert" className="mt-2 text-destructive">Saved Form 4137 facts remain stored for replaced W-2 employer IDs: {staleEmployers.join(', ')}.</p>}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {staleEmployers.length > 0 && (
              <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                Saved facts refer to a W-2 employer no longer present in the active set ({staleEmployers.join(', ')}). Resolve the W-2 correction before editing; existing facts remain unchanged.
              </p>
            )}
            {drafts.map((recipientDraft) => (
              <section key={recipientDraft.recipient} className="space-y-4 rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">{recipientDraft.recipient === 'primary' ? 'Primary taxpayer' : 'Spouse'} W-2 employers</h3>
                    <p className="text-xs text-muted-foreground">Enter 0 explicitly when there was no amount or no RRTA compensation.</p>
                  </div>
                  <div className="w-full max-w-xs">
                    {moneyInput(
                      `rrta-${recipientDraft.recipient}`,
                      recipientDraft.rrtaCompensationDollars,
                      'RRTA compensation from active W-2 box 14 (Form 4137 line 8)',
                      (value) => {
                        setAttested(false);
                        setDrafts((previous) => previous.map((row) => row.recipient === recipientDraft.recipient ? { ...row, rrtaCompensationDollars: value } : row));
                      },
                    )}
                    <p className="mt-1 text-xs text-muted-foreground">Enter the same total RRTA compensation you recorded for this recipient’s active W-2 box 14 entries. The return calculation blocks if these totals do not reconcile.</p>
                  </div>
                </div>

                {recipientDraft.employers.map((employer, employerIndex) => {
                  const employerKey = employer.employerId.replace(/[^A-Za-z0-9_-]/g, '_');
                  return (
                    <details key={employer.employerId} open className="rounded-md border border-border bg-muted/10 p-3">
                      <summary className="cursor-pointer font-medium">W-2 employer: {employer.employerId}</summary>
                      <div className="mt-4 space-y-5">
                        <div>
                          <p className="text-sm font-medium">Monthly tips</p>
                          <p className="mb-2 text-xs text-muted-foreground">Use the amounts from your records for each calendar month. A December amount reported timely in January belongs in the separate field below.</p>
                          <div className="overflow-x-auto">
                            <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
                              <thead>
                                <tr className="border-b border-border text-xs text-muted-foreground">
                                  <th scope="col" className="px-2 py-2">Month</th>
                                  <th scope="col" className="px-2 py-2">Tips received ($)</th>
                                  <th scope="col" className="px-2 py-2">Reported to employer during {taxYear} ($)</th>
                                </tr>
                              </thead>
                              <tbody>
                                {MONTHS.map((monthName, monthIndex) => (
                                  <tr key={monthName} className="border-b border-border/60">
                                    <th scope="row" className="px-2 py-2 font-normal">{monthName}</th>
                                    <td className="px-2 py-1.5">
                                      <Input
                                        type="text"
                                        inputMode="decimal"
                                        autoComplete="off"
                                        aria-label={`${monthName} tips received from ${employer.employerId}`}
                                        value={employer.tipsReceivedByMonthDollars[monthIndex]}
                                        onChange={(event) => updateMonth(recipientDraft.recipient, employer.employerId, 'tipsReceivedByMonthDollars', monthIndex, event.target.value)}
                                        required
                                      />
                                    </td>
                                    <td className="px-2 py-1.5">
                                      <Input
                                        type="text"
                                        inputMode="decimal"
                                        autoComplete="off"
                                        aria-label={`${monthName} tips reported during ${taxYear} to ${employer.employerId}`}
                                        value={employer.tipsReportedByMonthDollars[monthIndex]}
                                        onChange={(event) => updateMonth(recipientDraft.recipient, employer.employerId, 'tipsReportedByMonthDollars', monthIndex, event.target.value)}
                                        required
                                      />
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        <div className="grid gap-4 md:grid-cols-2">
                          {moneyInput(
                            `${employerKey}-prior-year-tips`,
                            employer.tipsReportedFromPriorYearDecemberByDeadlineDollars,
                            `December ${taxYear - 1} tips reported by ${priorYearDecemberDeadline}`,
                            (value) => updateEmployer(recipientDraft.recipient, employer.employerId, (row) => ({ ...row, tipsReportedFromPriorYearDecemberByDeadlineDollars: value })),
                          )}
                          {moneyInput(
                            `${employerKey}-next-year-tips`,
                            employer.tipsReportedTimelyByFollowingTaxYearDeadlineDollars,
                            `December ${taxYear} tips reported by ${followingYearDecemberDeadline}`,
                            (value) => updateEmployer(recipientDraft.recipient, employer.employerId, (row) => ({ ...row, tipsReportedTimelyByFollowingTaxYearDeadlineDollars: value })),
                          )}
                          {(taxYear === 2025 || taxYear === 2026) && moneyInput(
                            `${employerKey}-qualified-tips`,
                            employer.qualifiedUnreportedTipsDollars,
                            `Qualified unreported tips reported for ${taxYear === 2026 ? 'draft Schedule 1-A' : 'Schedule 1-A'} (not verified)`,
                            (value) => updateEmployer(recipientDraft.recipient, employer.employerId, (row) => ({ ...row, qualifiedUnreportedTipsDollars: value })),
                          )}
                          {moneyInput(
                            `${employerKey}-medicare-only`,
                            employer.medicareOnlyGovernmentTipsDollars,
                            'Government tips subject to Medicare only',
                            (value) => updateEmployer(recipientDraft.recipient, employer.employerId, (row) => ({ ...row, medicareOnlyGovernmentTipsDollars: value })),
                          )}
                          {(taxYear === 2025 || taxYear === 2026) && triStateInput(
                            `${employerKey}-listed-occupation`,
                            employer.tippedOccupationIsListed,
                            `Is the tipped occupation listed on the ${taxYear} qualified-tip list?`,
                            (value) => updateEmployer(recipientDraft.recipient, employer.employerId, (row) => ({ ...row, tippedOccupationIsListed: value })),
                          )}
                          {(taxYear === 2025 || taxYear === 2026) && triStateInput(
                            `${employerKey}-business-type`,
                            employer.tradeOrBusinessIsNotSpecifiedServiceBusiness,
                            `Do your records show this is not a specified service business for ${taxYear}?`,
                            (value) => updateEmployer(recipientDraft.recipient, employer.employerId, (row) => ({ ...row, tradeOrBusinessIsNotSpecifiedServiceBusiness: value })),
                          )}
                          {triStateInput(
                            `${employerKey}-supporting-records`,
                            employer.supportingStatementAvailable,
                            'Do you have a supporting statement or other records?',
                            (value) => updateEmployer(recipientDraft.recipient, employer.employerId, (row) => ({ ...row, supportingStatementAvailable: value })),
                          )}
                          {triStateInput(
                            `${employerKey}-allocated-records`,
                            employer.adequateRecordsSupportAllocatedTipsBelowBox8,
                            'Do adequate records support tips below W-2 box 8?',
                            (value) => updateEmployer(recipientDraft.recipient, employer.employerId, (row) => ({ ...row, adequateRecordsSupportAllocatedTipsBelowBox8: value })),
                          )}
                          <div className="space-y-1.5 md:col-span-2">
                            <Label htmlFor={`${employerKey}-source-reference`}>Your source note or document reference (optional)</Label>
                            <Input
                              id={`${employerKey}-source-reference`}
                              maxLength={240}
                              value={employer.sourceDocumentReference}
                              onChange={(event) => updateEmployer(recipientDraft.recipient, employer.employerId, (row) => ({ ...row, sourceDocumentReference: event.target.value }))}
                              placeholder="For example, a document name or page in your own records"
                            />
                            <p className="text-xs text-muted-foreground">This text does not link or verify an uploaded document.</p>
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground">Employer {employerIndex + 1} · entered amounts are saved in cents. Questions marked Yes/No describe your records and are not independently reviewed.</p>
                      </div>
                    </details>
                  );
                })}
                {factRecordIds[recipientDraft.recipient] && (
                  <Phase2Form4137SourceLinks
                    recipientFactId={factRecordIds[recipientDraft.recipient]!}
                    taxYear={taxYear}
                    purpose="employer-identity"
                  />
                )}
                {(taxYear === 2025 || taxYear === 2026) && factRecordIds[recipientDraft.recipient] && (
                  <Phase2Form4137SourceLinks
                    recipientFactId={factRecordIds[recipientDraft.recipient]!}
                    taxYear={taxYear}
                    purpose="qualified-tip"
                  />
                )}
              </section>
            ))}
            <label className="flex items-start gap-2 rounded-md border border-border p-3 text-sm">
              <input
                type="checkbox"
                checked={attested}
                onChange={(event) => setAttested(event.target.checked)}
                required
                className="mt-0.5 size-4 rounded border-input"
              />
              <span>I entered or reviewed every displayed amount and answer against my records. I understand this saves taxpayer-reported facts and does not verify evidence or authorize a calculation.</span>
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={saving || staleEmployers.length > 0 || !attested}>
                {saving ? 'Saving…' : `Save ${taxYear} Form 4137 facts`}
              </Button>
              <span className="text-xs text-muted-foreground">Calculation permitted: no · Verified facts: 0</span>
            </div>
          </form>
        )}
        <p className="text-xs text-muted-foreground">
          Form 4137 facts for {taxYear} remain taxpayer-reported and review-only. See the <a className="underline" href={form4137SourceUrl} target="_blank" rel="noreferrer">{taxYear} {taxYear === 2026 ? 'draft IRS Form 4137' : 'IRS Form 4137'}</a>
          {taxYear === 2026 && <> and the <a className="underline" href="https://www.irs.gov/pub/irs-dft/f1040s1a--dft.pdf" target="_blank" rel="noreferrer">2026 draft Schedule 1-A</a></>}.
          {' '}Discuss uncertain facts with a qualified tax professional.
        </p>
      </CardContent>
    </Card>
  );
}
