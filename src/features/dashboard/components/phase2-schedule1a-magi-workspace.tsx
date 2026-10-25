'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  schedule1AMagiAddbacksSchema,
  type Schedule1AMagiAddbacksBody,
} from '@/schemas/federal-schedule1a-magi.schemas';
import { Phase2Schedule1AMagiSourceLinks } from '@/features/dashboard/components/phase2-schedule1a-magi-source-links';

type FactKey = keyof Schedule1AMagiAddbacksBody;
type MagiDraft = Record<FactKey, string>;

interface FactResponse {
  readonly status?: string;
  readonly completion?: string;
  readonly sourceRecordId?: string | null;
  readonly facts?: unknown;
  readonly error?: string | { readonly message?: string };
}

const FIELDS: readonly { readonly key: FactKey; readonly label: string; readonly id: string }[] = [
  { key: 'puertoRicoExcludedIncomeCents', label: 'Puerto Rico excluded income · Schedule 1-A line 2a', id: 's1a-pr-income' },
  { key: 'form2555Line45Cents', label: 'Form 2555 line 45 · Schedule 1-A line 2b', id: 's1a-form2555-line45' },
  { key: 'form2555Line50Cents', label: 'Form 2555 line 50 · Schedule 1-A line 2c', id: 's1a-form2555-line50' },
  { key: 'form4563Line15Cents', label: 'Form 4563 line 15 · Schedule 1-A line 2d', id: 's1a-form4563-line15' },
];

function centsToDollars(value: number | null): string {
  if (value === null) return '';
  const cents = BigInt(value);
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
}

function dollarsToCents(value: string, label: string): number | null {
  const normalized = value.trim();
  if (normalized.length === 0) return null;
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) throw new Error(`${label}: enter a non-negative whole-dollar amount; use 0 if the amount is zero.`);
  const cents = BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0') || '0');
  if (cents % 100n !== 0n) throw new Error(`${label}: Schedule 1-A uses whole-dollar amounts; enter a whole-dollar value.`);
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`${label}: amount is too large to save safely.`);
  return Number(cents);
}

function draftFromFacts(facts: Schedule1AMagiAddbacksBody): MagiDraft {
  return {
    puertoRicoExcludedIncomeCents: centsToDollars(facts.puertoRicoExcludedIncomeCents),
    form2555Line45Cents: centsToDollars(facts.form2555Line45Cents),
    form2555Line50Cents: centsToDollars(facts.form2555Line50Cents),
    form4563Line15Cents: centsToDollars(facts.form4563Line15Cents),
  };
}

function apiError(payload: FactResponse, fallback: string): string {
  return typeof payload.error === 'string' ? payload.error : payload.error?.message ?? fallback;
}

export function Phase2Schedule1AMagiWorkspace({ taxYear }: { readonly taxYear: 2025 | 2026 }) {
  const [draft, setDraft] = useState<MagiDraft>({
    puertoRicoExcludedIncomeCents: '',
    form2555Line45Cents: '',
    form2555Line50Cents: '',
    form4563Line15Cents: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [completion, setCompletion] = useState('unresolved_fields');
  const [sourceRecordId, setSourceRecordId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/tax-accuracy/federal-w2/schedule1a-magi?taxYear=${taxYear}`, { cache: 'no-store' })
      .then(async (response) => {
        const payload = await response.json() as FactResponse;
        if (!response.ok) throw new Error(apiError(payload, `${taxYear} Schedule 1-A MAGI facts could not be loaded.`));
        const parsed = schedule1AMagiAddbacksSchema.safeParse(payload.facts);
        if (!parsed.success) throw new Error('Saved Schedule 1-A MAGI facts have an invalid shape and were not loaded into an editable form.');
        if (cancelled) return;
        setDraft(draftFromFacts(parsed.data));
        setCompletion(payload.completion ?? 'unresolved_fields');
        setSourceRecordId(typeof payload.sourceRecordId === 'string' ? payload.sourceRecordId : null);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : `${taxYear} Schedule 1-A MAGI facts could not be loaded.`);
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [taxYear]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      const facts = schedule1AMagiAddbacksSchema.parse({
        puertoRicoExcludedIncomeCents: dollarsToCents(draft.puertoRicoExcludedIncomeCents, 'Puerto Rico excluded income'),
        form2555Line45Cents: dollarsToCents(draft.form2555Line45Cents, 'Form 2555 line 45'),
        form2555Line50Cents: dollarsToCents(draft.form2555Line50Cents, 'Form 2555 line 50'),
        form4563Line15Cents: dollarsToCents(draft.form4563Line15Cents, 'Form 4563 line 15'),
      });
      const response = await fetch('/api/tax-accuracy/federal-w2/schedule1a-magi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taxYear, facts }),
      });
      const payload = await response.json() as FactResponse;
      if (!response.ok) throw new Error(apiError(payload, `${taxYear} Schedule 1-A MAGI facts could not be saved.`));
      const savedFacts = schedule1AMagiAddbacksSchema.safeParse(payload.facts);
      if (!savedFacts.success) throw new Error('The saved Schedule 1-A MAGI response has an invalid shape. Refresh to confirm the persisted facts.');
      setDraft(draftFromFacts(savedFacts.data));
      setCompletion(payload.completion ?? 'unresolved_fields');
      setSourceRecordId(typeof payload.sourceRecordId === 'string' ? payload.sourceRecordId : null);
      setNotice(taxYear === 2026
        ? 'Saved as 2026 draft taxpayer-reported facts. They remain unreviewed and are not used in tax, refund, or balance outputs.'
        : 'Saved as taxpayer-reported facts. They remain unreviewed and do not make a return filing-ready.');
      window.dispatchEvent(new Event('taxlayer:phase2-facts-updated'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `${taxYear} Schedule 1-A MAGI facts could not be saved.`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{taxYear} Schedule 1-A Part I · MAGI facts{taxYear === 2026 ? ' · Draft-year intake' : ''}</CardTitle>
        <CardDescription>
          Enter each applicable addback from the source forms. Leave an amount blank when it is unresolved; enter 0 only when you have confirmed that the amount is zero.
          {taxYear === 2026 && ' The 2026 Schedule 1-A is an IRS draft and these facts remain disconnected from tax calculations.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
          <p className="font-medium">Reported facts need review</p>
          <p className="mt-1 text-muted-foreground">
            These fields map to Schedule 1-A Part I lines 2a–2d for tax year {taxYear}. {taxYear === 2026
              ? 'The retained 2026 form is draft-only. These facts are stored for review and are not used to calculate candidate lines or tax outputs.'
              : 'A nonzero addback leaves the W-2-only result in review until the related return worksheets and source facts are reconciled. No filing-ready result is released.'}
          </p>
        </div>
        {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
        {notice && <p role="status" aria-live="polite" className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">{notice}</p>}
        <p className="text-sm text-muted-foreground" role="status">
          {loading ? `Loading saved ${taxYear} facts…` : completion === 'all_fields_reported' ? 'All four amounts have been reported; source review is still pending.' : 'One or more amounts are unresolved.'}
        </p>
        <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map(({ key, label, id }) => (
            <div key={key} className="space-y-1.5">
              <Label htmlFor={id}>{label} ($)</Label>
              <Input
                id={id}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={draft[key]}
                onChange={(event) => setDraft((previous) => ({ ...previous, [key]: event.target.value }))}
                placeholder="Leave blank if unresolved"
                aria-describedby={`${id}-hint`}
              />
              <p id={`${id}-hint`} className="text-xs text-muted-foreground">Enter a whole-dollar source amount; use 0 to report a confirmed zero.</p>
            </div>
          ))}
          <div className="sm:col-span-2">
            <Button type="submit" disabled={saving || loading}>{saving ? 'Saving…' : 'Save MAGI facts'}</Button>
          </div>
        </form>
        {sourceRecordId && <Phase2Schedule1AMagiSourceLinks sourceRecordId={sourceRecordId} taxYear={taxYear} />}
      </CardContent>
    </Card>
  );
}
