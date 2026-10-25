'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  saveFederalForm8919FactsSchema,
  type FederalForm8919EmployerFacts,
  type FederalForm8919RecipientFacts,
  type SaveFederalForm8919Facts,
} from '@/schemas/federal-form-8919.schemas';
import { Phase2Form8919SourceLinks } from '@/features/dashboard/components/phase2-form8919-source-links';

type Recipient = 'primary' | 'spouse';
type ReasonCode = 'A' | 'C' | 'G' | 'H';
type DataSource = FederalForm8919RecipientFacts['dataSource'];

interface EmployerDraft {
  readonly key: string;
  readonly formPage: number;
  readonly lineNumber: number;
  readonly firmName: string;
  readonly federalIdentificationNumber: string;
  readonly reasonCode: ReasonCode;
  readonly irsCorrespondenceDate: string;
  readonly received1099MiscOrNec: boolean;
  readonly formSs8FiledByReturnDate: boolean;
  readonly wages: string;
  readonly sourceDocumentReference: string;
}

interface RecipientDraft {
  readonly recipient: Recipient;
  readonly filingStatus: 'filed' | 'not_filed';
  readonly dataSource: DataSource;
  readonly employers: readonly EmployerDraft[];
}

interface StoredWorkspaceResponse {
  readonly records?: readonly FederalForm8919RecipientFacts[];
  readonly factIdsByRecipient?: Partial<Record<Recipient, string>>;
  readonly invalidPersistedRecordCount?: number;
}

function blankEmployer(key = `${Date.now()}-${Math.random()}`): EmployerDraft {
  return {
    key,
    formPage: 1,
    lineNumber: 1,
    firmName: '',
    federalIdentificationNumber: '',
    reasonCode: 'G',
    irsCorrespondenceDate: '',
    received1099MiscOrNec: false,
    formSs8FiledByReturnDate: false,
    wages: '',
    sourceDocumentReference: '',
  };
}

function blankRecipient(recipient: Recipient): RecipientDraft {
  return { recipient, filingStatus: 'not_filed', dataSource: 'user_entered', employers: [] };
}

function dollars(cents: number) {
  return (cents / 100).toFixed(2);
}

function dollarsToCents(value: string): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) throw new Error('Enter a positive wage amount with no more than two decimal places.');
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error('Enter a positive safe-cent wage amount.');
  return cents;
}

function toDrafts(records: readonly FederalForm8919RecipientFacts[]): readonly RecipientDraft[] {
  return (['primary', 'spouse'] as const).map((recipient) => {
    const record = records.find((candidate) => candidate.recipient === recipient);
    if (!record) return blankRecipient(recipient);
    return {
      recipient,
      filingStatus: record.filingStatus,
      dataSource: record.dataSource,
      employers: record.employers.map((employer, index) => ({
        key: `${recipient}-${employer.formPage}-${employer.lineNumber}-${index}`,
        formPage: employer.formPage,
        lineNumber: employer.lineNumber,
        firmName: employer.firmName,
        federalIdentificationNumber: employer.federalIdentificationNumber,
        reasonCode: employer.reasonCode,
        irsCorrespondenceDate: employer.irsCorrespondenceDate ?? '',
        received1099MiscOrNec: employer.received1099MiscOrNec,
        formSs8FiledByReturnDate: employer.formSs8FiledByReturnDate === true,
        wages: dollars(employer.wagesWithoutFicaWithholdingCents),
        sourceDocumentReference: employer.sourceDocumentReference ?? '',
      })),
    };
  });
}

function reindex(employers: readonly EmployerDraft[]): readonly EmployerDraft[] {
  return employers.map((employer, index) => ({
    ...employer,
    formPage: Math.floor(index / 5) + 1,
    lineNumber: (index % 5) + 1,
  }));
}

function recordsFromDrafts(drafts: readonly RecipientDraft[]): SaveFederalForm8919Facts['records'] {
  return drafts.map((record) => ({
    recipient: record.recipient,
    filingStatus: record.filingStatus,
    dataSource: record.dataSource,
    employers: record.employers.map((employer) => ({
      formPage: employer.formPage,
      lineNumber: employer.lineNumber,
      firmName: employer.firmName,
      federalIdentificationNumber: employer.federalIdentificationNumber,
      reasonCode: employer.reasonCode,
      irsCorrespondenceDate: employer.reasonCode === 'A' || employer.reasonCode === 'C'
        ? employer.irsCorrespondenceDate || null
        : null,
      received1099MiscOrNec: employer.received1099MiscOrNec,
      ...(employer.reasonCode === 'G' ? { formSs8FiledByReturnDate: employer.formSs8FiledByReturnDate } : {}),
      wagesWithoutFicaWithholdingCents: dollarsToCents(employer.wages),
      sourceDocumentReference: employer.sourceDocumentReference.trim() || null,
    } satisfies FederalForm8919EmployerFacts)),
  }));
}

async function readWorkspace(taxYear: 2024 | 2025 | 2026) {
  const response = await fetch(`/api/tax-accuracy/federal-w2/form-8919?taxYear=${taxYear}`, { cache: 'no-store' });
  const payload = await response.json() as StoredWorkspaceResponse & { error?: string | { message?: string } };
  if (!response.ok) {
    const apiError = typeof payload.error === 'string' ? payload.error : payload.error?.message;
    throw new Error(apiError || `${taxYear} Form 8919 facts could not be loaded.`);
  }
  return payload;
}

function updateRecipient(
  previous: readonly RecipientDraft[],
  recipient: Recipient,
  update: (record: RecipientDraft) => RecipientDraft,
) {
  return previous.map((record) => record.recipient === recipient ? update(record) : record);
}

function SourceSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: DataSource;
  onChange: (value: DataSource) => void;
}) {
  return (
    <select
      aria-label="How the Form 8919 facts were obtained"
      id={id}
      value={value}
      onChange={(event) => onChange(event.target.value as DataSource)}
      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
    >
      <option value="user_entered">Entered by taxpayer</option>
      <option value="document_extracted">Entered from a document</option>
      <option value="imported">Imported</option>
      <option value="estimated">Estimated</option>
    </select>
  );
}

function EmployerFields({
  recipient,
  taxYear,
  employer,
  onChange,
  onRemove,
}: {
  recipient: Recipient;
  taxYear: 2024 | 2025 | 2026;
  employer: EmployerDraft;
  onChange: (next: EmployerDraft) => void;
  onRemove: () => void;
}) {
  const prefix = `form8919-${recipient}-${employer.key}`;
  const reasonText: Record<ReasonCode, string> = {
    A: 'You filed Form SS-8 and received an IRS determination letter stating you are an employee of this firm.',
    C: 'You received other IRS correspondence stating you are an employee of this firm.',
    G: 'You filed Form SS-8 with the IRS and have not received a reply. The IRS may still disagree with this worker-status claim.',
    H: `You received a W-2 and a 1099-MISC or 1099-NEC from this firm for ${taxYear}, and the 1099 amount should have been included on the W-2. Do not file Form SS-8 for reason H.`,
  };

  return (
    <fieldset className="space-y-4 rounded-lg border p-4">
      <legend className="px-1 text-sm font-semibold">Page {employer.formPage}, line {employer.lineNumber}</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-firm`}>Firm name</Label>
          <Input id={`${prefix}-firm`} maxLength={180} value={employer.firmName} onChange={(event) => onChange({ ...employer, firmName: event.target.value })} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-ein`}>Firm federal identification number (EIN or SSN)</Label>
          <Input id={`${prefix}-ein`} maxLength={11} placeholder="12-3456789 or 123-45-6789" value={employer.federalIdentificationNumber} onChange={(event) => onChange({ ...employer, federalIdentificationNumber: event.target.value })} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-reason`}>Reason code</Label>
          <select
            id={`${prefix}-reason`}
            value={employer.reasonCode}
            onChange={(event) => onChange({ ...employer, reasonCode: event.target.value as ReasonCode, irsCorrespondenceDate: '', formSs8FiledByReturnDate: false })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="A">A — IRS SS-8 determination</option>
            <option value="C">C — Other IRS correspondence</option>
            <option value="G">G — Form SS-8 filed, no reply</option>
            <option value="H">H — W-2 and 1099 from the same firm</option>
          </select>
          <p className="text-xs text-muted-foreground">{reasonText[employer.reasonCode]}</p>
        </div>
        {(employer.reasonCode === 'A' || employer.reasonCode === 'C') && (
          <div className="space-y-2">
            <Label htmlFor={`${prefix}-date`}>IRS determination or correspondence date</Label>
            <Input id={`${prefix}-date`} type="date" value={employer.irsCorrespondenceDate} onChange={(event) => onChange({ ...employer, irsCorrespondenceDate: event.target.value })} required />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-1099`}>Did you receive Form 1099-MISC or Form 1099-NEC from this firm?</Label>
          <select
            id={`${prefix}-1099`}
            value={employer.received1099MiscOrNec ? 'yes' : 'no'}
            onChange={(event) => onChange({ ...employer, received1099MiscOrNec: event.target.value === 'yes' })}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="no">No</option>
            <option value="yes">Yes</option>
          </select>
        </div>
        {employer.reasonCode === 'G' && (
          <div className="space-y-2">
            <Label htmlFor={`${prefix}-ss8`}>Was Form SS-8 filed with the IRS by the return filing date?</Label>
            <select
              id={`${prefix}-ss8`}
              value={employer.formSs8FiledByReturnDate ? 'yes' : 'no'}
              onChange={(event) => onChange({ ...employer, formSs8FiledByReturnDate: event.target.value === 'yes' })}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="no">No</option>
              <option value="yes">Yes</option>
            </select>
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-wages`}>Wages with no Social Security or Medicare withholding and not reported on Form W-2 ($)</Label>
          <Input id={`${prefix}-wages`} type="number" min="0.01" step="0.01" value={employer.wages} onChange={(event) => onChange({ ...employer, wages: event.target.value })} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-source`}>Source document reference (optional)</Label>
          <Input id={`${prefix}-source`} maxLength={240} value={employer.sourceDocumentReference} onChange={(event) => onChange({ ...employer, sourceDocumentReference: event.target.value })} placeholder="Private document name or reference" />
        </div>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onRemove}>Remove firm line</Button>
    </fieldset>
  );
}

export function Phase2Form8919Workspace({ taxYear }: { readonly taxYear: 2024 | 2025 | 2026 }) {
  const [drafts, setDrafts] = useState<readonly RecipientDraft[]>([
    blankRecipient('primary'),
    blankRecipient('spouse'),
  ]);
  const [factIdsByRecipient, setFactIdsByRecipient] = useState<Partial<Record<Recipient, string>>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [attested, setAttested] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readWorkspace(taxYear).then((payload) => {
      if (cancelled) return;
      setDrafts(toDrafts(payload.records ?? []));
      setFactIdsByRecipient(payload.factIdsByRecipient ?? {});
      if ((payload.invalidPersistedRecordCount ?? 0) > 0) {
        setError('Saved Form 8919 facts are malformed. Review and save the complete recipient facts to replace them.');
      }
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : `${taxYear} Form 8919 facts could not be loaded.`);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [taxYear]);

  function changeRecipient(recipient: Recipient, update: (record: RecipientDraft) => RecipientDraft) {
    setAttested(false);
    setDrafts((previous) => updateRecipient(previous, recipient, update));
  }

  function changeEmployer(recipient: Recipient, key: string, update: (employer: EmployerDraft) => EmployerDraft) {
    changeRecipient(recipient, (record) => ({
      ...record,
      employers: record.employers.map((employer) => employer.key === key ? update(employer) : employer),
    }));
  }

  function addEmployer(recipient: Recipient) {
    changeRecipient(recipient, (record) => ({
      ...record,
      filingStatus: 'filed',
      employers: reindex([...record.employers, blankEmployer()]),
    }));
  }

  function removeEmployer(recipient: Recipient, key: string) {
    changeRecipient(recipient, (record) => ({
      ...record,
      employers: reindex(record.employers.filter((employer) => employer.key !== key)),
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      if (!attested) throw new Error('Confirm that you reviewed each status, reason code, wage, and supporting reference against your own records.');
      const records = recordsFromDrafts(drafts);
      const parsed = saveFederalForm8919FactsSchema.safeParse({ taxYear, records });
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Form 8919 facts are incomplete or invalid.');

      const response = await fetch('/api/tax-accuracy/federal-w2/form-8919', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const payload = await response.json() as {
        blockers?: readonly string[];
        factIdsByRecipient?: Partial<Record<Recipient, string>>;
        error?: string | { message?: string };
      };
      if (!response.ok) {
        const apiError = typeof payload.error === 'string' ? payload.error : payload.error?.message;
        throw new Error(payload.blockers?.join(' ') || apiError || 'Form 8919 facts could not be saved.');
      }
      setNotice(`Saved as taxpayer-entered ${taxYear} facts. This does not verify the source documents or determine worker status.`);
      setFactIdsByRecipient(payload.factIdsByRecipient ?? {});
      setAttested(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Form 8919 facts could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{taxYear} Form 8919</CardTitle>
        <CardDescription>
          Record filed/not-filed status for each person on a joint return, or for the primary taxpayer on another return. Reason codes and wage amounts remain taxpayer claims; this workspace does not decide employee status.
          {taxYear === 2026 && ' The retained 2026 IRS forms are drafts, so this year remains provisional and is not ready to file.'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? <p className="text-sm text-muted-foreground">Loading saved Form 8919 facts…</p> : (
          <form onSubmit={handleSubmit} className="space-y-6">
            {drafts.map((record) => (
              <section key={record.recipient} className="space-y-4 rounded-xl border p-4" aria-label={`${record.recipient} Form 8919 facts`}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="font-semibold">{record.recipient === 'primary' ? 'Primary taxpayer' : 'Spouse on a joint return'}</h3>
                    <p className="mt-1 text-xs text-muted-foreground">A separate Form 8919 is completed for each spouse who files one.</p>
                  </div>
                  <div className="w-full space-y-2 sm:max-w-64">
                    <Label htmlFor={`form8919-${record.recipient}-status`}>Did this person file Form 8919 for {taxYear}?</Label>
                    <select
                      id={`form8919-${record.recipient}-status`}
                      value={record.filingStatus}
                      onChange={(event) => changeRecipient(record.recipient, (current) => ({
                        ...current,
                        filingStatus: event.target.value as RecipientDraft['filingStatus'],
                        employers: event.target.value === 'not_filed' ? [] : current.employers,
                      }))}
                      className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                    >
                      <option value="not_filed">No — explicitly confirm not filed</option>
                      <option value="filed">Yes — enter firm rows below</option>
                    </select>
                  </div>
                </div>
                <div className="max-w-sm space-y-2">
                  <Label htmlFor={`form8919-${record.recipient}-source`}>How were these facts obtained?</Label>
                  <SourceSelect id={`form8919-${record.recipient}-source`} value={record.dataSource} onChange={(dataSource) => changeRecipient(record.recipient, (current) => ({ ...current, dataSource }))} />
                  {record.dataSource === 'estimated' && <p className="text-xs text-destructive">Estimated facts cannot support a Form 8919 tax calculation.</p>}
                </div>
                {record.filingStatus === 'filed' && (
                  <div className="space-y-4">
                    {record.employers.map((employer) => (
                      <EmployerFields
                        key={employer.key}
                        recipient={record.recipient}
                        taxYear={taxYear}
                        employer={employer}
                        onChange={(next) => changeEmployer(record.recipient, employer.key, () => next)}
                        onRemove={() => removeEmployer(record.recipient, employer.key)}
                      />
                    ))}
                    <Button type="button" variant="outline" onClick={() => addEmployer(record.recipient)} disabled={record.employers.length >= 250}>
                      Add firm line {record.employers.length >= 5 ? `(page ${Math.floor(record.employers.length / 5) + 1})` : ''}
                    </Button>
                    {record.employers.length === 0 && <p className="text-sm text-muted-foreground">Add at least one firm to complete the filed Form 8919.</p>}
                    {factIdsByRecipient[record.recipient] && (
                      <Phase2Form8919SourceLinks recipientFactId={factIdsByRecipient[record.recipient]!} taxYear={taxYear} />
                    )}
                  </div>
                )}
              </section>
            ))}

            <div className="space-y-3 rounded-lg bg-muted/35 p-4 text-sm">
              <p><strong>Before you save:</strong> confirm each person&apos;s filed/not-filed status. For reason G, Form SS-8 must have been filed with the IRS by the return filing date. Reason H requires a Form W-2 and Form 1099 from the same firm; do not file Form SS-8 for reason H.</p>
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={attested} onChange={(event) => setAttested(event.target.checked)} className="mt-1 size-4 rounded border-input" />
                <span>I reviewed these facts against my records and understand they remain my claims.</span>
              </label>
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {notice && <p role="status" className="text-sm text-emerald-700">{notice}</p>}
            <Button type="submit" disabled={saving || !attested}>{saving ? 'Saving…' : 'Save Form 8919 facts'}</Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
