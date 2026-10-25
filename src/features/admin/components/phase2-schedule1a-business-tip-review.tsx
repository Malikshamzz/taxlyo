'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  PHASE2_BUSINESS_TIP_ELIGIBILITY_CRITERIA,
  type Phase2BusinessTipEligibilityCriteria,
} from '@/engines/tax/accuracy/phase2-business-tip-eligibility-contract';

type ReviewYear = 2024 | 2025 | 2026;
type ReviewRecipient = 'primary' | 'spouse';

interface ReviewRecord {
  readonly taxYear: 2025 | 2026;
  readonly sourceRecordTable: 'tax_businesses' | 'tax_1099_forms';
  readonly sourceRecordId: string;
  readonly sourceArtifactId: string;
  readonly recipient: ReviewRecipient;
  readonly sourceField: string;
  readonly valueKind: 'amount' | 'text';
  readonly sourceName: string;
  readonly sourcePageLocator: string | null;
  readonly signedSourceUrl: string;
  readonly reviewStatus: string;
  readonly canReview: boolean;
}

function errorMessage(value: unknown): string {
  if (value && typeof value === 'object' && 'error' in value && typeof value.error === 'string') return value.error;
  return 'Schedule 1-A business-tip review could not be completed.';
}

function fieldLabel(field: string): string {
  const labels: Record<string, string> = {
    business_name: 'Business name',
    recipient: 'Taxpayer or spouse attribution',
    phase2_schedule1a_schedule_c_line31_net_profit_cents: 'Schedule C line 31 net profit',
    phase2_schedule1a_deductible_self_employment_tax_cents: 'Allocable deductible self-employment tax',
    phase2_schedule1a_self_employed_retirement_plan_deduction_cents: 'Allocable self-employed retirement-plan deduction',
    phase2_schedule1a_se_health_insurance_deduction_cents: 'Allocable self-employed health-insurance deduction',
    phase2_schedule1a_other_allocable_excluding_named_cents: 'Other allocable deductions not included in Schedule C line 31',
    payer_name: 'Form 1099 payer name',
    form_type: 'Form type',
    reporting_status: 'Form status (original, corrected, or disputed)',
    nec_box1_nonemployee_compensation_cents: 'Form 1099-NEC box 1 gross amount',
    misc_box3_other_income_cents: 'Form 1099-MISC box 3 gross amount',
    k_box1a_gross_amount_cents: 'Form 1099-K box 1(a) gross amount',
    phase2_schedule1a_qualified_tips_cents: '2025 qualified tips included in this Form 1099',
    nec_box1b_qualified_tips_cents: 'Draft 2026 Form 1099-NEC box 1(b) qualified tips',
    misc_box13a_qualified_tips_cents: 'Draft 2026 Form 1099-MISC box 13(a) qualified tips',
    k_box1c_qualified_tips_cents: 'Draft 2026 Form 1099-K box 1(c) qualified tips',
  };
  return labels[field] ?? field;
}

function isSignedAmount(field: string): boolean {
  return field === 'phase2_schedule1a_schedule_c_line31_net_profit_cents';
}

function observedValuePattern(field: string): RegExp {
  return isSignedAmount(field)
    ? /^-?(0|[1-9]\d*)(?:\.\d{1,2})?$/
    : /^(0|[1-9]\d*)(?:\.\d{1,2})?$/;
}

function blankEligibilityCriteria(): Phase2BusinessTipEligibilityCriteria {
  return Object.fromEntries(PHASE2_BUSINESS_TIP_ELIGIBILITY_CRITERIA.map(({ key }) => [key, null])) as Phase2BusinessTipEligibilityCriteria;
}

export function Phase2Schedule1ABusinessTipReview() {
  const [taxYear, setTaxYear] = useState<ReviewYear>(2025);
  const [records, setRecords] = useState<ReviewRecord[]>([]);
  const [selected, setSelected] = useState<ReviewRecord | null>(null);
  const [eligibilitySelected, setEligibilitySelected] = useState<ReviewRecord | null>(null);
  const [eligibilityCriteria, setEligibilityCriteria] = useState<Phase2BusinessTipEligibilityCriteria>(blankEligibilityCriteria);
  const [occupationCode, setOccupationCode] = useState('');
  const [eligibilityPage, setEligibilityPage] = useState('1');
  const [eligibilityReviewStatus, setEligibilityReviewStatus] = useState<'checking' | 'current' | 'stale' | 'not_reviewed' | 'unavailable' | null>(null);
  const [eligibilityLastStatus, setEligibilityLastStatus] = useState<string | null>(null);
  const [eligibilityBlockers, setEligibilityBlockers] = useState<string[]>([]);
  const [eligibilityNetIncomeLimitCents, setEligibilityNetIncomeLimitCents] = useState<number | null>(null);
  const [observedValue, setObservedValue] = useState('');
  const [sourcePage, setSourcePage] = useState('1');
  const [unableToReconcile, setUnableToReconcile] = useState(false);
  const [notApplicable, setNotApplicable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows: ReviewRecord[] = [];
      let afterId: string | null = null;
      let isNotApplicable = false;
      do {
        const params = new URLSearchParams({ taxYear: String(taxYear) });
        if (afterId) params.set('afterId', afterId);
        const response = await fetch(`/api/ms-admin/tax-reviews/phase2-schedule1a-business-tips?${params}`, { cache: 'no-store' });
        const body = await response.json().catch(() => null);
        if (!response.ok || !body || typeof body !== 'object') throw new Error(errorMessage(body));
        const result = body as {
          records?: unknown;
          nextCursor?: unknown;
          status?: unknown;
          calculationPermitted?: unknown;
          verifiedFactCount?: unknown;
        };
        if (!Array.isArray(result.records) || result.calculationPermitted !== false || result.verifiedFactCount !== 0) {
          throw new Error('The business-tip review queue returned an unexpected evidence status.');
        }
        if (result.status === 'not_applicable') isNotApplicable = true;
        rows.push(...result.records as ReviewRecord[]);
        if (typeof result.nextCursor === 'string') afterId = result.nextCursor;
        else if (result.nextCursor === null) afterId = null;
        else throw new Error('The business-tip review queue returned an invalid cursor.');
      } while (afterId !== null);
      setRecords(rows);
      setNotApplicable(isNotApplicable);
      if (selected && !rows.some((row) => row.sourceRecordTable === selected.sourceRecordTable
        && row.sourceRecordId === selected.sourceRecordId && row.sourceField === selected.sourceField)) {
        setSelected(null);
      }
      if (eligibilitySelected && !rows.some((row) => row.sourceRecordTable === eligibilitySelected.sourceRecordTable
        && row.sourceRecordId === eligibilitySelected.sourceRecordId && row.sourceArtifactId === eligibilitySelected.sourceArtifactId)) {
        setEligibilitySelected(null);
      }
    } catch (cause) {
      setRecords([]);
      setNotApplicable(false);
      setError(cause instanceof Error ? cause.message : 'The business-tip review queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [eligibilitySelected, selected, taxYear]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadQueue(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadQueue]);

  function openRecord(record: ReviewRecord) {
    setEligibilitySelected(null);
    setSelected(record);
    setObservedValue('');
    setSourcePage(record.sourcePageLocator && /^\d+$/.test(record.sourcePageLocator)
      ? record.sourcePageLocator
      : '1');
    setUnableToReconcile(false);
    setNotice('');
  }

  function openEligibilityReview(record: ReviewRecord) {
    setSelected(null);
    setEligibilitySelected(record);
    setEligibilityCriteria(blankEligibilityCriteria());
    setOccupationCode('');
    setEligibilityNetIncomeLimitCents(null);
    setEligibilityPage(record.sourcePageLocator && /^\d+$/.test(record.sourcePageLocator)
      ? record.sourcePageLocator
      : '1');
    setEligibilityReviewStatus('checking');
    setEligibilityLastStatus(null);
    setEligibilityBlockers([]);
    setNotice('');
    const params = new URLSearchParams({ taxYear: String(record.taxYear), businessId: record.sourceRecordId });
    void (async () => {
      try {
        const response = await fetch(`/api/ms-admin/tax-reviews/phase2-schedule1a-business-tip-eligibility?${params}`, { cache: 'no-store' });
        const body = await response.json().catch(() => null);
        if (!response.ok || !body || typeof body !== 'object') throw new Error(errorMessage(body));
        const result = body as { readonly reviewStatus?: unknown; readonly lastRecordedStatus?: unknown; readonly netIncomeLimitCents?: unknown; readonly calculationPermitted?: unknown; readonly verifiedFactCount?: unknown; readonly blockers?: unknown };
        if (!['current', 'stale', 'not_reviewed'].includes(String(result.reviewStatus))
          || result.calculationPermitted !== false || result.verifiedFactCount !== 0 || !Array.isArray(result.blockers)) {
          throw new Error('The latest eligibility review returned an unexpected evidence status.');
        }
        setEligibilityReviewStatus(result.reviewStatus as 'current' | 'stale' | 'not_reviewed');
        setEligibilityLastStatus(typeof result.lastRecordedStatus === 'string' ? result.lastRecordedStatus : null);
        setEligibilityNetIncomeLimitCents(typeof result.netIncomeLimitCents === 'number' && Number.isSafeInteger(result.netIncomeLimitCents) ? result.netIncomeLimitCents : null);
        setEligibilityBlockers(result.blockers.filter((blocker): blocker is string => typeof blocker === 'string'));
      } catch {
        setEligibilityReviewStatus('unavailable');
        setEligibilityBlockers(['The previous review could not be checked against current facts.']);
      }
    })();
  }

  async function submitEligibilityReview() {
    if (!eligibilitySelected) return;
    const page = Number(eligibilityPage);
    if (!Number.isInteger(page) || page < 1 || page > 300) {
      setError('Enter the source page number, from 1 to 300.');
      return;
    }
    const code = occupationCode.trim() || null;
    if (eligibilityCriteria.occupationOnIrsList === true && !/^\d{3}$/.test(code ?? '')) {
      setError('Enter the three-digit IRS tipped occupation code when the occupation criterion is marked Yes.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/ms-admin/tax-reviews/phase2-schedule1a-business-tip-eligibility', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear: eligibilitySelected.taxYear,
          businessId: eligibilitySelected.sourceRecordId,
          sourceArtifactId: eligibilitySelected.sourceArtifactId,
          recipient: eligibilitySelected.recipient,
          sourcePage: page,
          occupationCode: code,
          criteria: eligibilityCriteria,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(errorMessage(body));
      const result = body as { readonly review?: { readonly status?: string }; readonly netIncomeLimitCents?: unknown; readonly calculationPermitted?: unknown; readonly verifiedFactCount?: unknown };
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0 || typeof result.review?.status !== 'string'
        || typeof result.netIncomeLimitCents !== 'number' || !Number.isSafeInteger(result.netIncomeLimitCents)) {
        throw new Error('The eligibility review returned an unexpected evidence status.');
      }
      setEligibilityReviewStatus('current');
      setEligibilityLastStatus(result.review.status);
      setEligibilityNetIncomeLimitCents(result.netIncomeLimitCents);
      setEligibilityBlockers([]);
      setNotice(`The business-tip review was recorded as ${result.review.status}. It remains source evidence only and does not calculate a deduction or authorize filing.`);
      setEligibilitySelected(null);
      await loadQueue();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The business-tip eligibility review could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  async function submitReview() {
    if (!selected) return;
    const page = Number(sourcePage);
    if (!Number.isInteger(page) || page < 1 || page > 300) {
      setError('Enter the source page number, from 1 to 300.');
      return;
    }
    if (!unableToReconcile) {
      if (selected.valueKind === 'amount' && !observedValuePattern(selected.sourceField).test(observedValue.trim())) {
        setError(isSignedAmount(selected.sourceField)
          ? 'Enter the amount with no more than two decimal places. Schedule C line 31 may be negative; enter 0.00 for an explicit zero.'
          : 'Enter a nonnegative amount with no more than two decimal places. Enter 0.00 for an explicit zero.');
        return;
      }
      if (selected.valueKind === 'text' && observedValue.trim().length === 0) {
        setError('Enter the text or selection shown by the source.');
        return;
      }
    }
    setSaving(true);
    setError('');
    try {
      const response = await fetch('/api/ms-admin/tax-reviews/phase2-schedule1a-business-tips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taxYear: selected.taxYear,
          sourceRecordTable: selected.sourceRecordTable,
          sourceRecordId: selected.sourceRecordId,
          sourceArtifactId: selected.sourceArtifactId,
          recipient: selected.recipient,
          sourceField: selected.sourceField,
          observedValue: unableToReconcile ? null : observedValue.trim(),
          unableToReconcile,
          sourcePage: page,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(errorMessage(body));
      setNotice('The comparison was recorded as transcription evidence only. It does not establish source completeness, qualified-tip eligibility, tax treatment, or calculation approval.');
      await loadQueue();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The business-tip comparison could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  function renderObservedValue() {
    if (selected?.sourceField === 'recipient') {
      return <select id="phase2-s1a-business-tip-observed" value={observedValue} disabled={unableToReconcile} onChange={(event) => setObservedValue(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
        <option value="">Select attribution</option><option value="primary">Taxpayer</option><option value="spouse">Spouse</option>
      </select>;
    }
    if (selected?.sourceField === 'form_type') {
      return <select id="phase2-s1a-business-tip-observed" value={observedValue} disabled={unableToReconcile} onChange={(event) => setObservedValue(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
        <option value="">Select form type</option><option value="1099_nec">Form 1099-NEC</option><option value="1099_misc">Form 1099-MISC</option><option value="1099_k">Form 1099-K</option>
      </select>;
    }
    if (selected?.sourceField === 'reporting_status') {
      return <select id="phase2-s1a-business-tip-observed" value={observedValue} disabled={unableToReconcile} onChange={(event) => setObservedValue(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
        <option value="">Select form status</option><option value="original">Original</option><option value="corrected_replacement">Corrected replacement</option><option value="duplicate_disputed">Duplicate or disputed</option>
      </select>;
    }
    return <Input id="phase2-s1a-business-tip-observed" inputMode={selected?.valueKind === 'amount' ? 'decimal' : 'text'} value={observedValue} disabled={unableToReconcile} onChange={(event) => setObservedValue(event.target.value)} placeholder={selected?.valueKind === 'amount' ? '0.00' : 'Enter source text'} />;
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2">
          <Label htmlFor="phase2-s1a-business-tip-year">Tax year</Label>
          <select id="phase2-s1a-business-tip-year" value={taxYear} onChange={(event) => setTaxYear(Number(event.target.value) as ReviewYear)} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
            <option value={2024}>2024</option><option value={2025}>2025</option><option value={2026}>2026 draft</option>
          </select>
        </div>
        <Button type="button" variant="outline" disabled={loading || saving} onClick={() => void loadQueue()}>Refresh queue</Button>
        <p className="text-xs text-muted-foreground">2024 has no Schedule 1-A tip deduction. 2026 forms are draft-only. This queue never authorizes calculation.</p>
      </div>
      {notApplicable && <p role="status" className="text-sm text-muted-foreground">Business-tip source review is not applicable to 2024.</p>}
      {loading && records.length === 0 && <p role="status" className="text-sm text-muted-foreground">Loading business-tip source comparisons…</p>}
      {!loading && !notApplicable && records.length === 0 && <p className="text-sm text-muted-foreground">No linked business-tip source fields are waiting for comparison in {taxYear}.</p>}
      {records.length > 0 && (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50"><tr><th className="p-2">Recipient</th><th className="p-2">Source field</th><th className="p-2">Review status</th><th className="p-2">Source</th><th className="p-2">Eligibility</th></tr></thead>
            <tbody>{records.map((record) => (
              <tr key={`${record.sourceArtifactId}:${record.sourceRecordTable}:${record.sourceRecordId}:${record.sourceField}`} className="border-t">
                <td className="p-2">{record.recipient}</td>
                <td className="p-2">{fieldLabel(record.sourceField)}</td>
                <td className="p-2">{record.reviewStatus}</td>
                <td className="p-2"><Button type="button" size="sm" variant="outline" disabled={!record.canReview} onClick={() => openRecord(record)}>Review source</Button></td>
                <td className="p-2">{record.sourceRecordTable === 'tax_businesses' && record.sourceField === 'business_name' && (record.taxYear === 2025 || record.taxYear === 2026)
                  ? <Button type="button" size="sm" variant="outline" disabled={!record.canReview || saving} onClick={() => openEligibilityReview(record)}>Review tip eligibility</Button>
                  : <span className="text-muted-foreground">—</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {selected && (
        <div className="space-y-4 rounded-md border p-4">
          <div>
            <h3 className="font-medium">{selected.recipient} · {fieldLabel(selected.sourceField)}</h3>
            <p className="text-xs text-muted-foreground">Read the linked private source independently, then enter only the value shown for this exact field. A literal zero is a reviewable fact; a missing value cannot be treated as zero.</p>
          </div>
          <p className="text-sm">Source: {selected.sourceName}{selected.sourcePageLocator ? ` · ${selected.sourcePageLocator}` : ''}</p>
          <iframe title="Private source for Schedule 1-A business-tip review" src={selected.signedSourceUrl} className="h-[65vh] w-full rounded-md border" />
          <div className="grid gap-4 sm:grid-cols-3 sm:items-end">
            <div className="space-y-2"><Label htmlFor="phase2-s1a-business-tip-observed">Value shown by source{selected.valueKind === 'amount' ? ' ($)' : ''}</Label>{renderObservedValue()}</div>
            <div className="space-y-2"><Label htmlFor="phase2-s1a-business-tip-page">Source page</Label><Input id="phase2-s1a-business-tip-page" inputMode="numeric" value={sourcePage} onChange={(event) => setSourcePage(event.target.value)} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={unableToReconcile} onChange={(event) => setUnableToReconcile(event.target.checked)} />Unable to reconcile from this source</label>
          </div>
          <div className="flex flex-wrap gap-2"><Button type="button" disabled={saving || !selected.canReview} onClick={() => void submitReview()}>{saving ? 'Recording…' : 'Record independent comparison'}</Button><Button type="button" variant="outline" disabled={saving} onClick={() => setSelected(null)}>Close source</Button></div>
        </div>
      )}
      {eligibilitySelected && (
        <div className="space-y-4 rounded-md border p-4">
          <div>
            <h3 className="font-medium">{eligibilitySelected.recipient} · self-employed business-tip eligibility</h3>
            <p className="text-xs text-muted-foreground">Review the actual work, tip records, information-return reporting, and deductions allocable to this business. The business activity inventory and all current business-tip source comparisons must already match. 2026 findings remain draft-only.</p>
          </div>
          {eligibilityReviewStatus === 'checking' && <p role="status" className="text-sm text-muted-foreground">Checking the latest saved decision against current business, Form 1099, inventory, and source evidence…</p>}
          {eligibilityReviewStatus === 'not_reviewed' && <p role="status" className="text-sm text-muted-foreground">No prior eligibility adjudication is recorded for this business.</p>}
          {eligibilityReviewStatus === 'current' && <p role="status" className="text-sm">Latest saved review: current · {eligibilityLastStatus ?? 'reviewed'}. The record remains evidence only.</p>}
          {eligibilityReviewStatus === 'stale' && <p role="status" className="text-sm text-amber-700">Latest saved review: stale · {eligibilityLastStatus ?? 'reviewed'}. Reconcile current evidence and submit a new review.</p>}
          {eligibilityReviewStatus === 'unavailable' && <p role="alert" className="text-sm text-destructive">The saved decision could not be checked; the server will revalidate all requirements before accepting a new review.</p>}
          {eligibilityBlockers.length > 0 && <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">{eligibilityBlockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>}
          <p className="text-sm">Source: {eligibilitySelected.sourceName}{eligibilitySelected.sourcePageLocator ? ` · ${eligibilitySelected.sourcePageLocator}` : ''}</p>
          <iframe title="Private source for self-employed business-tip eligibility review" src={eligibilitySelected.signedSourceUrl} className="h-[65vh] w-full rounded-md border" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="phase2-business-tip-occupation-code">IRS tipped occupation code</Label><Input id="phase2-business-tip-occupation-code" inputMode="numeric" maxLength={3} value={occupationCode} onChange={(event) => setOccupationCode(event.target.value)} placeholder="For example, 101" /></div>
            <p className="text-sm text-muted-foreground">Per-business net-income limit: {eligibilityNetIncomeLimitCents === null ? 'calculated after source review' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(eligibilityNetIncomeLimitCents / 100)}. The saved amount comes from the reviewed Schedule 1-A worksheet arithmetic, not a reviewer-entered value.</p>
          </div>
          <div className="space-y-3">
            <h4 className="text-sm font-medium">Eligibility and allocation findings</h4>
            {PHASE2_BUSINESS_TIP_ELIGIBILITY_CRITERIA.map(({ key, label, authority }) => (
              <div key={key} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_12rem] sm:items-center">
                <div><p className="text-sm">{label}</p><p className="text-xs text-muted-foreground">{authority}</p></div>
                <select aria-label={label} value={eligibilityCriteria[key] === null ? '' : eligibilityCriteria[key] ? 'yes' : 'no'} onChange={(event) => setEligibilityCriteria((current) => ({ ...current, [key]: event.target.value === 'yes' ? true : event.target.value === 'no' ? false : null }))} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
                  <option value="">Unresolved</option><option value="yes">Yes</option><option value="no">No</option>
                </select>
              </div>
            ))}
          </div>
          <div className="space-y-2"><Label htmlFor="phase2-business-tip-eligibility-page">Source page</Label><Input id="phase2-business-tip-eligibility-page" inputMode="numeric" value={eligibilityPage} onChange={(event) => setEligibilityPage(event.target.value)} /></div>
          <div className="flex flex-wrap gap-2"><Button type="button" disabled={saving} onClick={() => void submitEligibilityReview()}>{saving ? 'Recording…' : 'Record independent eligibility review'}</Button><Button type="button" variant="outline" disabled={saving} onClick={() => setEligibilitySelected(null)}>Close source</Button></div>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
    </section>
  );
}
