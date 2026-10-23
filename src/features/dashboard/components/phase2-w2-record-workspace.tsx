'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  W2_COMPENSATION_KINDS,
  type W2CompensationKind,
} from '@/engines/tax/accuracy/federal-w2-compensation';
import { Phase2W2SourceLinks } from '@/features/dashboard/components/phase2-w2-source-links';

type Recipient = 'primary' | 'spouse';
type ReportingStatus = 'original' | 'corrected_replacement';
type DataSource = 'user_entered' | 'document_extracted' | 'estimated' | 'imported';
type Box8Status = '' | 'unresolved' | 'confirmed_zero' | 'amount';
type Box14AmountStatus = '' | 'unresolved' | 'confirmed_zero' | 'amount';
type EvidenceAnswer = 'unknown' | 'yes' | 'no';

interface W2CompensationLine {
  readonly kind: W2CompensationKind;
  readonly amountCents: number;
  readonly tippedOccupationIsListed?: boolean;
  readonly qualifiedOvertimePremiumCents?: number;
  readonly supportingStatementAvailable?: boolean;
}

interface W2CompensationLineDraft {
  readonly kind: W2CompensationKind;
  readonly amountDollars: string;
  readonly tippedOccupationIsListed: EvidenceAnswer;
  readonly qualifiedOvertimePremiumDollars: string;
  readonly supportingStatementAvailable: EvidenceAnswer;
}

const COMPENSATION_KIND_LABELS: Readonly<Record<W2CompensationKind, string>> = {
  salary: 'Salary / regular wages',
  bonus: 'Bonus',
  commission: 'Commission',
  ordinary_overtime: 'Ordinary overtime wages',
  qualified_overtime_wages: 'Overtime wages claimed for the overtime deduction',
  qualified_tip: 'W-2 reported tips claimed as qualified tips',
  nonqualified_tip: 'W-2 reported tips not classified as qualified tips',
  taxable_fringe_benefit: 'Taxable fringe benefit',
  taxable_group_term_life: 'Taxable group-term life insurance',
  w2_reported_stock_compensation: 'W-2 reported stock compensation',
  severance: 'Severance',
  supplemental_compensation: 'Other supplemental compensation',
  traditional_401k_deferral: 'Traditional 401(k) deferral',
  eligible_hsa_cafeteria_contribution: 'Eligible HSA / cafeteria contribution',
  employer_retirement_contribution: 'Employer retirement contribution',
  dependent_care_excluded_benefit: 'Excluded dependent-care benefit',
  dependent_care_taxable_excess: 'Taxable dependent-care excess',
  employer_health_insurance: 'Employer health insurance',
};
const COMPENSATION_KIND_SET = new Set<string>(W2_COMPENSATION_KINDS);

interface SavedW2Record {
  readonly id: string;
  readonly employerId: string;
  readonly employmentRelationshipId: string;
  readonly recipient: Recipient;
  readonly reportingStatus: ReportingStatus;
  readonly correctsW2Id: string | null;
  readonly box1FederalTaxableWagesCents: number;
  readonly box2FederalIncomeTaxWithheldCents: number;
  readonly box3SocialSecurityWagesCents: number;
  readonly box4SocialSecurityTaxWithheldCents: number;
  readonly box5MedicareWagesCents: number;
  readonly box6MedicareTaxWithheldCents: number;
  readonly box7SocialSecurityTipsCents: number;
  readonly box8AllocatedTipsCents: number | null;
  readonly box14RrtaCompensationCents: number | null;
  readonly box14AdditionalMedicareTaxWithheldCents: number | null;
  readonly compensationLines: readonly W2CompensationLine[];
  readonly supplementalWithholdingMethod: 'aggregate' | 'flat_rate' | 'other' | null;
  readonly dataSource: DataSource;
  readonly sourceDocumentReference: string | null;
  readonly metadata: Readonly<Record<string, unknown>>;
}

interface W2Draft {
  readonly employerId: string;
  readonly employmentRelationshipId: string;
  readonly recipient: Recipient;
  readonly reportingStatus: ReportingStatus;
  readonly correctsW2Id: string;
  readonly box1Dollars: string;
  readonly box2Dollars: string;
  readonly box3Dollars: string;
  readonly box4Dollars: string;
  readonly box5Dollars: string;
  readonly box6Dollars: string;
  readonly box7Dollars: string;
  readonly box8Status: Box8Status;
  readonly box8Dollars: string;
  readonly box14RrtaStatus: Box14AmountStatus;
  readonly box14RrtaDollars: string;
  readonly box14AdditionalMedicareWithheldStatus: Box14AmountStatus;
  readonly box14AdditionalMedicareWithheldDollars: string;
  readonly sourceDocumentReference: string;
  readonly supplementalWithholdingMethod: '' | 'aggregate' | 'flat_rate' | 'other';
  readonly compensationLines: readonly W2CompensationLineDraft[];
  readonly metadata: Readonly<Record<string, unknown>>;
}


const MONEY_FIELDS = [
  { key: 'box1Dollars', label: 'Box 1 · federal taxable wages' },
  { key: 'box2Dollars', label: 'Box 2 · federal income tax withheld' },
  { key: 'box3Dollars', label: 'Box 3 · Social Security wages' },
  { key: 'box4Dollars', label: 'Box 4 · Social Security tax withheld' },
  { key: 'box5Dollars', label: 'Box 5 · Medicare wages and tips' },
  { key: 'box6Dollars', label: 'Box 6 · Medicare tax withheld' },
  { key: 'box7Dollars', label: 'Box 7 · Social Security tips' },
] as const;

function centsToDollars(value: number): string {
  const cents = BigInt(value);
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

function dollarsToCents(value: string, label: string): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) throw new Error(`${label}: enter a non-negative amount with no more than two decimal places.`);
  const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`${label}: amount is too large to save safely.`);
  return Number(cents);
}

function safeCents(value: unknown): number | undefined {
  const amount = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value)
      ? Number(value)
      : Number.NaN;
  return Number.isSafeInteger(amount) && amount >= 0 ? amount : undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseSavedCompensationLine(value: unknown): W2CompensationLine | null {
  if (!isObject(value) || typeof value.kind !== 'string' || !COMPENSATION_KIND_SET.has(value.kind)) return null;
  const amountCents = safeCents(value.amountCents);
  const tippedOccupationIsListed = value.tippedOccupationIsListed;
  const qualifiedOvertimePremiumCents = value.qualifiedOvertimePremiumCents === undefined
    ? undefined
    : safeCents(value.qualifiedOvertimePremiumCents);
  const supportingStatementAvailable = value.supportingStatementAvailable;
  const allowedKeys = new Set([
    'kind',
    'amountCents',
    'tippedOccupationIsListed',
    'qualifiedOvertimePremiumCents',
    'supportingStatementAvailable',
  ]);
  if (amountCents === undefined
    || (tippedOccupationIsListed !== undefined && typeof tippedOccupationIsListed !== 'boolean')
    || (qualifiedOvertimePremiumCents === undefined && value.qualifiedOvertimePremiumCents !== undefined)
    || (supportingStatementAvailable !== undefined && typeof supportingStatementAvailable !== 'boolean')
    || Object.keys(value).some((key) => !allowedKeys.has(key))) return null;
  return {
    kind: value.kind as W2CompensationKind,
    amountCents,
    ...(tippedOccupationIsListed !== undefined ? { tippedOccupationIsListed } : {}),
    ...(qualifiedOvertimePremiumCents !== undefined ? { qualifiedOvertimePremiumCents } : {}),
    ...(supportingStatementAvailable !== undefined ? { supportingStatementAvailable } : {}),
  };
}

function evidenceAnswer(value: boolean | undefined): EvidenceAnswer {
  return value === true ? 'yes' : value === false ? 'no' : 'unknown';
}

function evidenceBoolean(value: EvidenceAnswer): boolean | undefined {
  return value === 'yes' ? true : value === 'no' ? false : undefined;
}

function parseSavedW2Record(value: unknown): SavedW2Record | null {
  if (!isObject(value)) return null;
  const cents = {
    box1FederalTaxableWagesCents: safeCents(value.box1FederalTaxableWagesCents),
    box2FederalIncomeTaxWithheldCents: safeCents(value.box2FederalIncomeTaxWithheldCents),
    box3SocialSecurityWagesCents: safeCents(value.box3SocialSecurityWagesCents),
    box4SocialSecurityTaxWithheldCents: safeCents(value.box4SocialSecurityTaxWithheldCents),
    box5MedicareWagesCents: safeCents(value.box5MedicareWagesCents),
    box6MedicareTaxWithheldCents: safeCents(value.box6MedicareTaxWithheldCents),
    box7SocialSecurityTipsCents: safeCents(value.box7SocialSecurityTipsCents),
  };
  const box8 = value.box8AllocatedTipsCents === null ? null : safeCents(value.box8AllocatedTipsCents);
  const box14Rrta = value.box14RrtaCompensationCents === null ? null : safeCents(value.box14RrtaCompensationCents);
  const box14AdditionalMedicare = value.box14AdditionalMedicareTaxWithheldCents === null
    ? null
    : safeCents(value.box14AdditionalMedicareTaxWithheldCents);
  const source = value.dataSource;
  const supplemental = value.supplementalWithholdingMethod;
  const sourceReference = value.sourceDocumentReference;
  const metadata = value.metadata;
  const compensationLines = Array.isArray(value.compensationLines)
    ? value.compensationLines.map(parseSavedCompensationLine)
    : null;
  if (Object.values(cents).some((amount) => amount === undefined)
    || (value.box8AllocatedTipsCents !== null && box8 === undefined)
    || (value.box14RrtaCompensationCents !== null && box14Rrta === undefined)
    || (value.box14AdditionalMedicareTaxWithheldCents !== null && box14AdditionalMedicare === undefined)
    || typeof value.id !== 'string'
    || typeof value.employerId !== 'string'
    || typeof value.employmentRelationshipId !== 'string'
    || (value.recipient !== 'primary' && value.recipient !== 'spouse')
    || (value.reportingStatus !== 'original' && value.reportingStatus !== 'corrected_replacement')
    || (value.correctsW2Id !== null && typeof value.correctsW2Id !== 'string')
    || (source !== 'user_entered' && source !== 'document_extracted' && source !== 'estimated' && source !== 'imported')
    || (supplemental !== null && supplemental !== 'aggregate' && supplemental !== 'flat_rate' && supplemental !== 'other')
    || (sourceReference !== null && typeof sourceReference !== 'string')
    || compensationLines === null
    || compensationLines.some((line) => line === null)
    || !isObject(metadata)) return null;
  return {
    id: value.id,
    employerId: value.employerId,
    employmentRelationshipId: value.employmentRelationshipId,
    recipient: value.recipient,
    reportingStatus: value.reportingStatus,
    correctsW2Id: value.correctsW2Id,
    box1FederalTaxableWagesCents: cents.box1FederalTaxableWagesCents!,
    box2FederalIncomeTaxWithheldCents: cents.box2FederalIncomeTaxWithheldCents!,
    box3SocialSecurityWagesCents: cents.box3SocialSecurityWagesCents!,
    box4SocialSecurityTaxWithheldCents: cents.box4SocialSecurityTaxWithheldCents!,
    box5MedicareWagesCents: cents.box5MedicareWagesCents!,
    box6MedicareTaxWithheldCents: cents.box6MedicareTaxWithheldCents!,
    box7SocialSecurityTipsCents: cents.box7SocialSecurityTipsCents!,
    box8AllocatedTipsCents: box8 as number | null,
    box14RrtaCompensationCents: box14Rrta as number | null,
    box14AdditionalMedicareTaxWithheldCents: box14AdditionalMedicare as number | null,
    compensationLines: compensationLines as W2CompensationLine[],
    supplementalWithholdingMethod: supplemental,
    dataSource: source,
    sourceDocumentReference: sourceReference,
    metadata,
  };
}

function blankDraft(): W2Draft {
  return {
    employerId: '',
    employmentRelationshipId: '',
    recipient: 'primary',
    reportingStatus: 'original',
    correctsW2Id: '',
    box1Dollars: '',
    box2Dollars: '',
    box3Dollars: '',
    box4Dollars: '',
    box5Dollars: '',
    box6Dollars: '',
    box7Dollars: '',
    box8Status: '',
    box8Dollars: '',
    box14RrtaStatus: '',
    box14RrtaDollars: '',
    box14AdditionalMedicareWithheldStatus: '',
    box14AdditionalMedicareWithheldDollars: '',
    sourceDocumentReference: '',
    supplementalWithholdingMethod: '',
    compensationLines: [],
    metadata: {},
  };
}

function blankCompensationLine(kind: W2CompensationKind = 'salary'): W2CompensationLineDraft {
  return {
    kind,
    amountDollars: '',
    tippedOccupationIsListed: 'unknown',
    qualifiedOvertimePremiumDollars: '',
    supportingStatementAvailable: 'unknown',
  };
}

function draftFromRecord(record: SavedW2Record): W2Draft {
  return {
    employerId: record.employerId,
    employmentRelationshipId: record.employmentRelationshipId,
    recipient: record.recipient,
    reportingStatus: record.reportingStatus,
    correctsW2Id: record.correctsW2Id ?? '',
    box1Dollars: centsToDollars(record.box1FederalTaxableWagesCents),
    box2Dollars: centsToDollars(record.box2FederalIncomeTaxWithheldCents),
    box3Dollars: centsToDollars(record.box3SocialSecurityWagesCents),
    box4Dollars: centsToDollars(record.box4SocialSecurityTaxWithheldCents),
    box5Dollars: centsToDollars(record.box5MedicareWagesCents),
    box6Dollars: centsToDollars(record.box6MedicareTaxWithheldCents),
    box7Dollars: centsToDollars(record.box7SocialSecurityTipsCents),
    box8Status: record.box8AllocatedTipsCents === null
      ? 'unresolved'
      : record.box8AllocatedTipsCents === 0 ? 'confirmed_zero' : 'amount',
    box8Dollars: record.box8AllocatedTipsCents === null ? '' : centsToDollars(record.box8AllocatedTipsCents),
    box14RrtaStatus: record.box14RrtaCompensationCents === null
      ? 'unresolved'
      : record.box14RrtaCompensationCents === 0 ? 'confirmed_zero' : 'amount',
    box14RrtaDollars: record.box14RrtaCompensationCents === null ? '' : centsToDollars(record.box14RrtaCompensationCents),
    box14AdditionalMedicareWithheldStatus: record.box14AdditionalMedicareTaxWithheldCents === null
      ? 'unresolved'
      : record.box14AdditionalMedicareTaxWithheldCents === 0 ? 'confirmed_zero' : 'amount',
    box14AdditionalMedicareWithheldDollars: record.box14AdditionalMedicareTaxWithheldCents === null
      ? ''
      : centsToDollars(record.box14AdditionalMedicareTaxWithheldCents),
    sourceDocumentReference: record.sourceDocumentReference ?? '',
    supplementalWithholdingMethod: record.supplementalWithholdingMethod ?? '',
    compensationLines: record.compensationLines.map((line) => ({
      kind: line.kind,
      amountDollars: centsToDollars(line.amountCents),
      tippedOccupationIsListed: evidenceAnswer(line.tippedOccupationIsListed),
      qualifiedOvertimePremiumDollars: line.qualifiedOvertimePremiumCents === undefined
        ? ''
        : centsToDollars(line.qualifiedOvertimePremiumCents),
      supportingStatementAvailable: evidenceAnswer(line.supportingStatementAvailable),
    })),
    metadata: record.metadata,
  };
}

function moneyField(id: string, label: string, value: string, onChange: (value: string) => void, required = true) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label} ($)</Label>
      <Input id={id} type="text" inputMode="decimal" autoComplete="off" value={value} onChange={(event) => onChange(event.target.value)} required={required} />
    </div>
  );
}

export function Phase2W2RecordWorkspace({ taxYear }: { readonly taxYear: 2024 | 2025 }) {
  const [records, setRecords] = useState<readonly SavedW2Record[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [draft, setDraft] = useState<W2Draft>(blankDraft);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [attested, setAttested] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadRecords = useCallback(async (): Promise<readonly SavedW2Record[]> => {
    const response = await fetch(`/api/tax-accuracy/federal-w2?taxYear=${taxYear}`, { cache: 'no-store' });
    const payload = await response.json() as { w2Records?: unknown; error?: string | { message?: string } };
    if (!response.ok) {
      const message = typeof payload.error === 'string' ? payload.error : payload.error?.message;
      throw new Error(message ?? `${taxYear} W-2 records could not be loaded.`);
    }
    if (!Array.isArray(payload.w2Records)) throw new Error(`The ${taxYear} W-2 record response has an invalid shape.`);
    const parsed = payload.w2Records.map(parseSavedW2Record);
    if (parsed.some((record) => record === null)) throw new Error('A saved W-2 record is malformed and cannot be edited safely.');
    return parsed as SavedW2Record[];
  }, [taxYear]);

  useEffect(() => {
    let cancelled = false;
    void loadRecords().then((loaded) => {
      if (!cancelled) setRecords(loaded);
    }).catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : `${taxYear} W-2 records could not be loaded.`);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [loadRecords, taxYear]);

  function selectRecord(id: string) {
    setSelectedId(id);
    const record = records.find((candidate) => candidate.id === id);
    setDraft(record ? draftFromRecord(record) : blankDraft());
    setAttested(false);
    setError(null);
    setNotice(null);
  }

  function updateDraft<K extends keyof W2Draft>(key: K, value: W2Draft[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
    setAttested(false);
  }

  function updateCompensationLine(index: number, patch: Partial<W2CompensationLineDraft>) {
    setDraft((previous) => ({
      ...previous,
      compensationLines: previous.compensationLines.map((line, lineIndex) => (
        lineIndex === index ? { ...line, ...patch } : line
      )),
    }));
    setAttested(false);
  }

  function changeCompensationKind(index: number, kind: W2CompensationKind) {
    updateCompensationLine(index, {
      kind,
      tippedOccupationIsListed: 'unknown',
      qualifiedOvertimePremiumDollars: '',
      supportingStatementAvailable: 'unknown',
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      if (!attested) throw new Error('Confirm that you checked each W-2 value against the source form before saving.');
      if (draft.reportingStatus === 'corrected_replacement' && !draft.correctsW2Id) {
        throw new Error('Select the original W-2 that this corrected replacement replaces.');
      }
      const box8AllocatedTipsCents = draft.box8Status === 'confirmed_zero'
        ? 0
        : draft.box8Status === 'amount'
          ? dollarsToCents(draft.box8Dollars, 'W-2 box 8 allocated tips')
          : draft.box8Status === 'unresolved'
            ? null
            : (() => { throw new Error('Choose whether W-2 box 8 is unresolved, confirmed zero, or an amount.'); })();
      const box14RrtaCompensationCents = draft.box14RrtaStatus === 'confirmed_zero'
        ? 0
        : draft.box14RrtaStatus === 'amount'
          ? dollarsToCents(draft.box14RrtaDollars, 'W-2 box 14 RRTA compensation')
          : draft.box14RrtaStatus === 'unresolved'
            ? null
            : (() => { throw new Error('Choose whether Form W-2 box 14 RRTA compensation is unresolved, confirmed zero, or an amount.'); })();
      const box14AdditionalMedicareTaxWithheldCents = draft.box14AdditionalMedicareWithheldStatus === 'confirmed_zero'
        ? 0
        : draft.box14AdditionalMedicareWithheldStatus === 'amount'
          ? dollarsToCents(draft.box14AdditionalMedicareWithheldDollars, 'W-2 box 14 Additional Medicare Tax withheld')
          : draft.box14AdditionalMedicareWithheldStatus === 'unresolved'
            ? null
            : (() => { throw new Error('Choose whether Form W-2 box 14 RRTA Additional Medicare withholding is unresolved, confirmed zero, or an amount.'); })();
      const compensationLines = draft.compensationLines.map((line, index) => {
        const tippedOccupationIsListed = evidenceBoolean(line.tippedOccupationIsListed);
        const supportingStatementAvailable = evidenceBoolean(line.supportingStatementAvailable);
        const qualifiedOvertimePremiumCents = line.qualifiedOvertimePremiumDollars.trim()
          ? dollarsToCents(line.qualifiedOvertimePremiumDollars, `compensation line ${index + 1} qualified overtime premium`)
          : undefined;
        return {
          kind: line.kind,
          amountCents: dollarsToCents(line.amountDollars, `compensation line ${index + 1} amount`),
          ...(tippedOccupationIsListed !== undefined ? { tippedOccupationIsListed } : {}),
          ...(qualifiedOvertimePremiumCents !== undefined ? { qualifiedOvertimePremiumCents } : {}),
          ...(supportingStatementAvailable !== undefined ? { supportingStatementAvailable } : {}),
        };
      });
      const record = {
        ...(selectedId ? { id: selectedId } : {}),
        employerId: draft.employerId.trim(),
        employmentRelationshipId: draft.employmentRelationshipId.trim(),
        recipient: draft.recipient,
        reportingStatus: draft.reportingStatus,
        correctsW2Id: draft.reportingStatus === 'corrected_replacement' ? draft.correctsW2Id : null,
        box1FederalTaxableWagesCents: dollarsToCents(draft.box1Dollars, 'W-2 box 1'),
        box2FederalIncomeTaxWithheldCents: dollarsToCents(draft.box2Dollars, 'W-2 box 2'),
        box3SocialSecurityWagesCents: dollarsToCents(draft.box3Dollars, 'W-2 box 3'),
        box4SocialSecurityTaxWithheldCents: dollarsToCents(draft.box4Dollars, 'W-2 box 4'),
        box5MedicareWagesCents: dollarsToCents(draft.box5Dollars, 'W-2 box 5'),
        box6MedicareTaxWithheldCents: dollarsToCents(draft.box6Dollars, 'W-2 box 6'),
        box7SocialSecurityTipsCents: dollarsToCents(draft.box7Dollars, 'W-2 box 7'),
        box8AllocatedTipsCents,
        box14RrtaCompensationCents,
        box14AdditionalMedicareTaxWithheldCents,
        ...(compensationLines.length > 0 ? { compensationLines } : {}),
        supplementalWithholdingMethod: draft.supplementalWithholdingMethod || null,
        dataSource: 'user_entered' as const,
        sourceDocumentReference: draft.sourceDocumentReference.trim() || null,
        metadata: draft.metadata,
      };
      const response = await fetch('/api/tax-accuracy/federal-w2', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taxYear, record }),
      });
      const payload = await response.json() as { error?: string | { message?: string } };
      if (!response.ok) {
        const message = typeof payload.error === 'string' ? payload.error : payload.error?.message;
        throw new Error(message ?? `${taxYear} W-2 facts could not be saved.`);
      }
      setNotice('W-2 values saved as taxpayer-entered facts. Source evidence and tax treatment remain unverified.');
      setAttested(false);
      try {
        const loaded = await loadRecords();
        setRecords(loaded);
        if (!selectedId && response.status === 201) {
          const saved = loaded.find((candidate) => candidate.employerId === record.employerId
            && candidate.employmentRelationshipId === record.employmentRelationshipId
            && candidate.reportingStatus === record.reportingStatus);
          if (saved) {
            setSelectedId(saved.id);
            setDraft(draftFromRecord(saved));
          }
        }
      } catch {
        setError('The W-2 facts were saved, but updated records could not be reloaded. Refresh this page to confirm the saved values.');
      }
      window.dispatchEvent(new Event('taxlayer:w2-records-updated'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `${taxYear} W-2 facts could not be saved.`);
    } finally {
      setSaving(false);
    }
  }

  const originalRecords = records.filter((record) => record.reportingStatus === 'original');

  return (
    <Card>
      <CardHeader>
        <CardTitle>{taxYear} Form W-2 box facts</CardTitle>
        <CardDescription>
          Enter or correct a W-2 from the source form. These amounts are taxpayer-reported and are not a final tax calculation.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
        {notice && <p role="status" aria-live="polite" className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">{notice}</p>}
        <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          <p className="font-medium">No filing-ready result is produced here.</p>
          <p className="mt-1 text-muted-foreground">Source references and compensation classifications are taxpayer claims, not document links or independent verification. Missing or inconsistent compensation rows keep affected tax results in review.</p>
        </div>

        {loading ? (
          <p role="status" className="text-sm text-muted-foreground">Loading your {taxYear} W-2 records…</p>
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-[1fr_2fr]">
              <div className="space-y-1.5">
                <Label htmlFor="w2-record-select">Saved W-2 record</Label>
                <select
                  id="w2-record-select"
                  value={selectedId}
                  onChange={(event) => selectRecord(event.target.value)}
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <option value="">Add a new W-2</option>
                  {records.map((record) => (
                    <option key={record.id} value={record.id}>
                      {record.employerId} · {record.recipient} · {record.reportingStatus} · {record.id.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </div>
              <p className="self-end text-xs text-muted-foreground">
                {records.length} saved W-2 record{records.length === 1 ? '' : 's'} for {taxYear}. Editing a saved W-2 preserves its existing compensation-line and metadata details.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="w2-employer">Employer name / stable ID</Label>
                  <Input id="w2-employer" maxLength={180} value={draft.employerId} onChange={(event) => updateDraft('employerId', event.target.value)} required />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="w2-employment-relationship">Employment relationship ID</Label>
                  <Input id="w2-employment-relationship" maxLength={180} value={draft.employmentRelationshipId} onChange={(event) => updateDraft('employmentRelationshipId', event.target.value)} required />
                  <p className="text-xs text-muted-foreground">Use a stable label; it can match the employer name when you have one job with that employer.</p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="w2-recipient">W-2 recipient</Label>
                  <select
                    id="w2-recipient"
                    value={draft.recipient}
                      onChange={(event) => {
                        const recipient = event.target.value as Recipient;
                        updateDraft('recipient', recipient);
                        if (draft.reportingStatus === 'corrected_replacement') updateDraft('correctsW2Id', '');
                      }}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <option value="primary">Primary taxpayer</option>
                    <option value="spouse">Spouse</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="w2-reporting-status">Form status</Label>
                  <select
                    id="w2-reporting-status"
                    value={draft.reportingStatus}
                    onChange={(event) => updateDraft('reportingStatus', event.target.value as ReportingStatus)}
                    disabled={Boolean(selectedId)}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none disabled:opacity-60"
                  >
                    <option value="original">Original W-2</option>
                    <option value="corrected_replacement">Corrected replacement W-2</option>
                  </select>
                </div>
                {draft.reportingStatus === 'corrected_replacement' && (
                  <div className="space-y-1.5 md:col-span-2">
                    <Label htmlFor="w2-corrects-id">Original W-2 being replaced</Label>
                    <select
                      id="w2-corrects-id"
                      value={draft.correctsW2Id}
                      onChange={(event) => updateDraft('correctsW2Id', event.target.value)}
                      required
                      disabled={Boolean(selectedId)}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <option value="">Select the original W-2</option>
                      {originalRecords.filter((record) => record.recipient === draft.recipient).map((record) => <option key={record.id} value={record.id}>{record.employerId} · {record.id.slice(0, 8)}</option>)}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {MONEY_FIELDS.map(({ key, label }) => (
                  <div key={key}>
                    {moneyField(`w2-${key}`, label, draft[key], (value) => updateDraft(key, value))}
                  </div>
                ))}
                <div className="space-y-1.5">
                  <Label htmlFor="w2-box8-status">Box 8 · allocated tips status</Label>
                  <select
                    id="w2-box8-status"
                    value={draft.box8Status}
                    onChange={(event) => updateDraft('box8Status', event.target.value as Box8Status)}
                    required
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <option value="">Choose status</option>
                    <option value="unresolved">Not determined (save as unresolved)</option>
                    <option value="confirmed_zero">Source shows blank or $0</option>
                    <option value="amount">Source shows a dollar amount</option>
                  </select>
                </div>
                {draft.box8Status === 'amount' && (
                  <div>{moneyField('w2-box8-amount', 'Box 8 · allocated tips', draft.box8Dollars, (value) => updateDraft('box8Dollars', value))}</div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="w2-box14-rrta-status">Box 14 · RRTA compensation and tips</Label>
                  <select
                    id="w2-box14-rrta-status"
                    value={draft.box14RrtaStatus}
                    onChange={(event) => updateDraft('box14RrtaStatus', event.target.value as Box14AmountStatus)}
                    required
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <option value="">Choose status</option>
                    <option value="unresolved">Not determined (save as unresolved)</option>
                    <option value="confirmed_zero">Source shows blank or $0</option>
                    <option value="amount">Source shows a dollar amount</option>
                  </select>
                </div>
                {draft.box14RrtaStatus === 'amount' && (
                  <div>{moneyField('w2-box14-rrta-amount', 'Box 14 · RRTA compensation and tips', draft.box14RrtaDollars, (value) => updateDraft('box14RrtaDollars', value))}</div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="w2-box14-rrta-withheld-status">Box 14 · RRTA Additional Medicare Tax withheld</Label>
                  <select
                    id="w2-box14-rrta-withheld-status"
                    value={draft.box14AdditionalMedicareWithheldStatus}
                    onChange={(event) => updateDraft('box14AdditionalMedicareWithheldStatus', event.target.value as Box14AmountStatus)}
                    required
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <option value="">Choose status</option>
                    <option value="unresolved">Not determined (save as unresolved)</option>
                    <option value="confirmed_zero">Source shows blank or $0</option>
                    <option value="amount">Source shows a dollar amount</option>
                  </select>
                </div>
                {draft.box14AdditionalMedicareWithheldStatus === 'amount' && (
                  <div>{moneyField('w2-box14-rrta-withheld-amount', 'Box 14 · RRTA Additional Medicare Tax withheld', draft.box14AdditionalMedicareWithheldDollars, (value) => updateDraft('box14AdditionalMedicareWithheldDollars', value))}</div>
                )}
              </div>
              <p className="text-xs text-muted-foreground">Use only the amounts labeled RRTA compensation and RRTA Additional Medicare Tax in box 14. Other box 14 entries are outside this calculation. Enter a confirmed zero when either item is blank.</p>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="w2-supplemental-method">Supplemental withholding method (if stated)</Label>
                  <select
                    id="w2-supplemental-method"
                    value={draft.supplementalWithholdingMethod}
                    onChange={(event) => updateDraft('supplementalWithholdingMethod', event.target.value as W2Draft['supplementalWithholdingMethod'])}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <option value="">Not stated</option>
                    <option value="aggregate">Aggregate method</option>
                    <option value="flat_rate">Flat-rate method</option>
                    <option value="other">Other / not listed</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="w2-source-reference">Source note (optional)</Label>
                  <Input id="w2-source-reference" maxLength={240} value={draft.sourceDocumentReference} onChange={(event) => updateDraft('sourceDocumentReference', event.target.value)} placeholder="Document name or page in your own records" />
                  <p className="text-xs text-muted-foreground">This does not link or verify an uploaded file.</p>
                </div>
              </div>

              <section className="space-y-4 rounded-md border border-border p-4" aria-labelledby="w2-compensation-heading">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 id="w2-compensation-heading" className="text-sm font-semibold">Compensation classifications</h3>
                    <p className="mt-1 text-xs text-muted-foreground">Enter amounts from pay records that explain the W-2 boxes. The ledger must reconcile to boxes 1, 3, 5, and 7; totals that do not reconcile remain in review.</p>
                  </div>
                  <Button type="button" variant="outline" onClick={() => updateDraft('compensationLines', [...draft.compensationLines, blankCompensationLine()])}>Add compensation line</Button>
                </div>
                {draft.compensationLines.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No compensation classifications entered. Tip and overtime deduction paths that need line detail may remain unavailable.</p>
                ) : (
                  <div className="space-y-4">
                    {draft.compensationLines.map((line, index) => (
                      <fieldset key={`w2-compensation-${index}`} className="grid gap-4 rounded-md border border-border p-3 md:grid-cols-2 xl:grid-cols-3">
                        <legend className="px-1 text-xs font-medium">Compensation line {index + 1}</legend>
                        <div className="space-y-1.5">
                          <Label htmlFor={`w2-compensation-${index}-kind`}>Classification</Label>
                          <select
                            id={`w2-compensation-${index}-kind`}
                            value={line.kind}
                            onChange={(event) => changeCompensationKind(index, event.target.value as W2CompensationKind)}
                            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                          >
                            {W2_COMPENSATION_KINDS.map((kind) => <option key={kind} value={kind}>{COMPENSATION_KIND_LABELS[kind]}</option>)}
                          </select>
                        </div>
                        <div>{moneyField(`w2-compensation-${index}-amount`, 'Gross amount from pay record', line.amountDollars, (value) => updateCompensationLine(index, { amountDollars: value }))}</div>
                        {line.kind === 'qualified_tip' && (
                          <>
                            <div className="space-y-1.5">
                              <Label htmlFor={`w2-compensation-${index}-occupation`}>Is the occupation on the applicable tipped-occupation list?</Label>
                              <select
                                id={`w2-compensation-${index}-occupation`}
                                value={line.tippedOccupationIsListed}
                                onChange={(event) => updateCompensationLine(index, { tippedOccupationIsListed: event.target.value as EvidenceAnswer })}
                                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                              >
                                <option value="unknown">Not determined</option>
                                <option value="yes">Yes</option>
                                <option value="no">No</option>
                              </select>
                            </div>
                            <div className="space-y-1.5">
                              <Label htmlFor={`w2-compensation-${index}-tip-support`}>Do pay records support this tip amount?</Label>
                              <select
                                id={`w2-compensation-${index}-tip-support`}
                                value={line.supportingStatementAvailable}
                                onChange={(event) => updateCompensationLine(index, { supportingStatementAvailable: event.target.value as EvidenceAnswer })}
                                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                              >
                                <option value="unknown">Not determined</option>
                                <option value="yes">Yes</option>
                                <option value="no">No</option>
                              </select>
                            </div>
                          </>
                        )}
                        {line.kind === 'qualified_overtime_wages' && (
                          <>
                            <div>{moneyField(`w2-compensation-${index}-premium`, 'Qualified overtime premium only', line.qualifiedOvertimePremiumDollars, (value) => updateCompensationLine(index, { qualifiedOvertimePremiumDollars: value }), false)}</div>
                            <div className="space-y-1.5">
                              <Label htmlFor={`w2-compensation-${index}-overtime-support`}>Do pay records support the overtime premium?</Label>
                              <select
                                id={`w2-compensation-${index}-overtime-support`}
                                value={line.supportingStatementAvailable}
                                onChange={(event) => updateCompensationLine(index, { supportingStatementAvailable: event.target.value as EvidenceAnswer })}
                                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                              >
                                <option value="unknown">Not determined</option>
                                <option value="yes">Yes</option>
                                <option value="no">No</option>
                              </select>
                              <p className="text-xs text-muted-foreground">Enter only the FLSA premium above the regular rate; do not enter all overtime pay as the premium.</p>
                            </div>
                          </>
                        )}
                        <div className="flex items-end">
                          <Button type="button" variant="outline" onClick={() => updateDraft('compensationLines', draft.compensationLines.filter((_, lineIndex) => lineIndex !== index))}>Remove line</Button>
                        </div>
                      </fieldset>
                    ))}
                  </div>
                )}
              </section>

              <label className="flex items-start gap-2 rounded-md border border-border p-3 text-sm">
                <input type="checkbox" checked={attested} onChange={(event) => setAttested(event.target.checked)} required className="mt-0.5 size-4 rounded border-input" />
                <span>I checked each displayed amount against the source W-2. I understand these facts are taxpayer-entered and are not independently verified.</span>
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={saving || !attested}>{saving ? 'Saving…' : selectedId ? 'Save W-2 changes' : 'Save W-2'}</Button>
                {selectedId && <Button type="button" variant="outline" onClick={() => selectRecord('')}>Add another W-2</Button>}
                <span className="text-xs text-muted-foreground">Tax year {taxYear} · no filing result is released</span>
              </div>
            </form>
            {selectedId && <Phase2W2SourceLinks w2RecordId={selectedId} taxYear={taxYear} />}
          </>
        )}
      </CardContent>
    </Card>
  );
}
