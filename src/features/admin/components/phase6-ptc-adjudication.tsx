'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  buildPhase6PtcReviewAdjudication,
  createBlankPhase6PtcAdjudicationForm,
  createBlankPhase6PtcSharedPolicyAllocation,
  phase6PtcAdjudicationToFormState,
  type Phase6PtcAdjudicationFormState,
  type Phase6PtcAllocationBasis,
  type Phase6PtcAllocationSituation,
  type Phase6PtcMonthlyFormEntry,
} from '@/features/admin/phase6-ptc-adjudication-form';
import type {
  Phase6PtcAllocationSourceStatement,
  Phase6PtcReviewAdjudication,
} from '@/engines/tax/accuracy/phase6-ptc-review-adjudication-contract';

const monthNames = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const allocationSituations: readonly { value: Phase6PtcAllocationSituation; label: string }[] = [
  { value: 'divorced_or_legally_separated_situation_1', label: 'Situation 1 · divorced or legally separated' },
  { value: 'married_filing_separately_situation_2', label: 'Situation 2 · married, filing separately' },
  { value: 'two_tax_families_situation_3', label: 'Situation 3 · two tax families, no APTC' },
  { value: 'two_tax_families_situation_4', label: 'Situation 4 · other shared-policy cases' },
];
const priorTaxYears = [2022, 2023, 2024] as const;

function allocationBasesForSituation(
  situation: Phase6PtcAllocationSituation,
): readonly { value: Phase6PtcAllocationBasis; label: string }[] {
  switch (situation) {
    case 'divorced_or_legally_separated_situation_1':
      return [
        { value: 'agreed', label: 'Agreed percentage' },
        { value: 'equal_split_no_agreement', label: '50/50 because there is no agreement' },
      ];
    case 'married_filing_separately_situation_2':
      return [{ value: 'required_equal_split_situation_2', label: 'Required 50/50 allocation' }];
    case 'two_tax_families_situation_3':
      return [{ value: 'proportional_coverage_family_slcsp_situation_3', label: 'Proportional to each tax family’s applicable SLCSP premiums' }];
    case 'two_tax_families_situation_4':
      return [
        { value: 'agreed', label: 'Agreed percentage' },
        { value: 'proportional_enrolled_individuals', label: 'Proportional to enrolled individuals' },
      ];
  }
}

function allocationSituationsForFilingStatus(
  filingStatus: Phase6PtcAdjudicationFormState['filingStatus'],
) {
  if (filingStatus === 'married_separately') {
    return allocationSituations.filter((situation) =>
      situation.value === 'married_filing_separately_situation_2',
    );
  }
  return allocationSituations.filter((situation) =>
    situation.value !== 'married_filing_separately_situation_2',
  );
}

interface QueueClaim {
  readonly id: string;
}

interface QueueResponse {
  readonly claims: readonly QueueClaim[];
  readonly nextCursor: string | null;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

interface ClaimOption {
  readonly id: string;
}

interface AdjudicationResponse {
  readonly reviewStatus: 'not_recorded' | 'current' | 'stale';
  readonly adjudication?: Phase6PtcReviewAdjudication;
  readonly allocationSources?: readonly Phase6PtcAllocationSourceStatement[];
  readonly reviewSequence?: string;
  readonly calculationPermitted: false;
  readonly verifiedFactCount: 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isAllocationSourceStatement(value: unknown): value is Phase6PtcAllocationSourceStatement {
  if (!isRecord(value)
    || Object.keys(value).some((key) => !['statementRecordKey', 'policyNumberReviewed', 'monthlyAmounts'].includes(key))
    || typeof value.statementRecordKey !== 'string'
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.statementRecordKey)
    || typeof value.policyNumberReviewed !== 'boolean'
    || !Array.isArray(value.monthlyAmounts)
    || value.monthlyAmounts.length !== 12) return false;

  return value.monthlyAmounts.every((month, index) => isRecord(month)
    && Object.keys(month).every((key) => [
      'month',
      'columnAEnrollmentPremiumDollars',
      'columnBSLCSPPremiumDollars',
      'columnCAdvancePremiumTaxCreditDollars',
    ].includes(key))
    && month.month === index + 1
    && [
      month.columnAEnrollmentPremiumDollars,
      month.columnBSLCSPPremiumDollars,
      month.columnCAdvancePremiumTaxCreditDollars,
    ].every((amount) => amount === null || (typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 0)));
}

function errorText(body: unknown): string {
  if (isRecord(body)) {
    if (typeof body.error === 'string') return body.error;
    if (typeof body.message === 'string') return body.message;
  }
  return 'The tax-review request could not be completed.';
}

async function readJson(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

function controlClassName() {
  return 'h-8 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50';
}

function CheckField({
  checked,
  id,
  label,
  onChange,
}: {
  readonly checked: boolean;
  readonly id: string;
  readonly label: string;
  readonly onChange: (checked: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex items-start gap-2 text-sm leading-5">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
        className="mt-1 size-4 shrink-0 accent-primary"
      />
      <span>{label}</span>
    </label>
  );
}

function FormSection({
  children,
  description,
  title,
}: {
  readonly children: ReactNode;
  readonly description?: string;
  readonly title: string;
}) {
  return (
    <fieldset className="space-y-4 rounded-xl border border-border p-4">
      <legend className="px-1 text-base font-semibold">{title}</legend>
      {description ? <p className="-mt-2 text-sm text-muted-foreground">{description}</p> : null}
      {children}
    </fieldset>
  );
}

export function Phase6PtcAdjudication() {
  const [claims, setClaims] = useState<QueueClaim[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedClaimId, setSelectedClaimId] = useState('');
  const [form, setForm] = useState<Phase6PtcAdjudicationFormState>(createBlankPhase6PtcAdjudicationForm);
  const [allocationSources, setAllocationSources] = useState<readonly Phase6PtcAllocationSourceStatement[]>([]);
  const [queueLoading, setQueueLoading] = useState(true);
  const [recordLoading, setRecordLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sourceReady, setSourceReady] = useState(false);
  const [reviewStatus, setReviewStatus] = useState<'not_recorded' | 'current' | 'stale' | null>(null);
  const [queueError, setQueueError] = useState('');
  const [sourceError, setSourceError] = useState('');
  const [formErrors, setFormErrors] = useState<readonly string[]>([]);
  const [notice, setNotice] = useState('');

  const claimOptions = useMemo(() => claims
    .map(({ id }) => ({ id } satisfies ClaimOption))
    .sort((left, right) => left.id.localeCompare(right.id)), [claims]);

  const allocationSourceOptions = useMemo(() => allocationSources
    .filter((source) => source.policyNumberReviewed)
    .map((source, index) => ({
      ...source,
      label: `Active Form 1095-A statement ${index + 1} · ${source.statementRecordKey.slice(0, 8)}`,
    })), [allocationSources]);

  const loadQueue = useCallback(async (afterId?: string, append = false) => {
    setQueueLoading(true);
    setQueueError('');
    try {
      const query = new URLSearchParams({ taxYear: '2025' });
      if (afterId) query.set('afterId', afterId);
      const response = await fetch(`/api/ms-admin/tax-reviews/phase6-ptc?${query.toString()}`, { cache: 'no-store' });
      const body = await readJson(response);
      if (!response.ok || !isRecord(body)) throw new Error(errorText(body));
      const result = body as unknown as QueueResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0
        || !Array.isArray(result.claims) || !result.claims.every((claim) =>
          isRecord(claim) && typeof claim.id === 'string')) {
        throw new Error('The Form 1095-A queue returned an unexpected evidence status.');
      }
      setClaims((previous) => {
        if (!append) return [...result.claims];
        const known = new Set(previous.map((claim) => claim.id));
        return [...previous, ...result.claims.filter((claim) => !known.has(claim.id))];
      });
      setNextCursor(result.nextCursor);
      if (!append) setSelectedClaimId(result.claims[0]?.id ?? '');
    } catch (error) {
      setQueueError(error instanceof Error ? error.message : 'The Form 1095-A queue could not be loaded.');
    } finally {
      setQueueLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadQueue(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadQueue]);

  const loadCurrentAdjudication = useCallback(async (claimId: string, signal?: AbortSignal): Promise<boolean> => {
    if (!claimId) {
      setRecordLoading(false);
      setSourceReady(false);
      setReviewStatus(null);
      setSourceError('');
      setAllocationSources([]);
      setForm(createBlankPhase6PtcAdjudicationForm());
      return false;
    }
    setRecordLoading(true);
    setSourceReady(false);
    setReviewStatus(null);
    setSourceError('');
    setAllocationSources([]);
    setFormErrors([]);
    setNotice('');
    try {
      const query = new URLSearchParams({ claimId, taxYear: '2025' });
      const response = await fetch(`/api/ms-admin/tax-reviews/phase6-ptc-adjudications?${query.toString()}`, {
        cache: 'no-store',
        signal,
      });
      const body = await readJson(response);
      if (!response.ok || !isRecord(body)) throw new Error(errorText(body));
      const result = body as unknown as AdjudicationResponse;
      if (result.calculationPermitted !== false || result.verifiedFactCount !== 0
        || !['not_recorded', 'current', 'stale'].includes(result.reviewStatus)) {
        throw new Error('The adjudication service returned an unexpected evidence status.');
      }
      if (!Array.isArray(result.allocationSources) || !result.allocationSources.every(isAllocationSourceStatement)) {
        throw new Error('The adjudication service returned invalid Form 1095-A allocation source options.');
      }
      setReviewStatus(result.reviewStatus);
      setAllocationSources(result.allocationSources);
      setForm(result.adjudication
        ? phase6PtcAdjudicationToFormState(result.adjudication)
        : createBlankPhase6PtcAdjudicationForm());
      setSourceReady(true);
      return true;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return false;
      setSourceError(error instanceof Error ? error.message : 'Current source evidence could not be verified.');
      setAllocationSources([]);
      setForm(createBlankPhase6PtcAdjudicationForm());
      return false;
    } finally {
      if (!signal?.aborted) setRecordLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void loadCurrentAdjudication(selectedClaimId, controller.signal);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [loadCurrentAdjudication, selectedClaimId]);

  function updateForm<Key extends keyof Phase6PtcAdjudicationFormState>(
    key: Key,
    value: Phase6PtcAdjudicationFormState[Key],
  ) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function updateFilingStatus(value: Phase6PtcAdjudicationFormState['filingStatus']) {
    setForm((current) => ({
      ...current,
      filingStatus: value,
      ...(value !== current.filingStatus && current.sharedPolicyAllocations.length > 0 ? {
        sharedPolicyAllocationPresent: false,
        sharedPolicyAllocationFactsVerified: false,
        sharedPolicyAllocations: [],
      } : {}),
    }));
  }

  function createAllocationForFilingStatus(
    filingStatus: Phase6PtcAdjudicationFormState['filingStatus'],
  ) {
    const allocation = createBlankPhase6PtcSharedPolicyAllocation();
    if (filingStatus === 'married_separately') {
      allocation.allocationSituation = 'married_filing_separately_situation_2';
      allocation.allocationBasis = 'required_equal_split_situation_2';
    }
    return allocation;
  }

  function updateMonth(index: number, key: keyof Omit<Phase6PtcMonthlyFormEntry, 'month'>, value: string) {
    setForm((current) => ({
      ...current,
      monthlyAmounts: current.monthlyAmounts.map((entry, currentIndex) =>
        currentIndex === index ? { ...entry, [key]: value } : entry,
      ),
    }));
  }

  function updatePriorUse(index: number, claimed: boolean) {
    setForm((current) => ({
      ...current,
      mfsPriorUseHistory: current.mfsPriorUseHistory.map((value, currentIndex) =>
        currentIndex === index ? claimed : value,
      ) as [boolean, boolean, boolean],
    }));
  }

  function updateAllocation(
    allocationReference: string,
    patch: Partial<Phase6PtcAdjudicationFormState['sharedPolicyAllocations'][number]>,
  ) {
    setForm((current) => ({
      ...current,
      sharedPolicyAllocations: current.sharedPolicyAllocations.map((allocation) =>
        allocation.allocationReference === allocationReference ? { ...allocation, ...patch } : allocation,
      ),
    }));
  }

  function updateSharedPolicyAllocationPresent(present: boolean) {
    setForm((current) => ({
      ...current,
      sharedPolicyAllocationPresent: present,
      sharedPolicyAllocations: present
        ? current.sharedPolicyAllocations.length > 0
          ? current.sharedPolicyAllocations
          : [createAllocationForFilingStatus(current.filingStatus)]
        : [],
      sharedPolicyAllocationFactsVerified: present && current.sharedPolicyAllocations.length > 0
        ? current.sharedPolicyAllocationFactsVerified
        : false,
    }));
  }

  function removeAllocation(allocationReference: string) {
    setForm((current) => {
      const sharedPolicyAllocations = current.sharedPolicyAllocations.filter(
        (allocation) => allocation.allocationReference !== allocationReference,
      );
      return {
        ...current,
        sharedPolicyAllocations,
        sharedPolicyAllocationPresent: sharedPolicyAllocations.length > 0,
        sharedPolicyAllocationFactsVerified: sharedPolicyAllocations.length > 0
          ? current.sharedPolicyAllocationFactsVerified
          : false,
      };
    });
  }

  function updateAllocationBasis(
    allocationReference: string,
    allocationBasis: Phase6PtcAllocationBasis,
  ) {
    updateAllocation(allocationReference, {
      allocationBasis,
      allocationPercentage: '',
      coveredIndividualsInTaxFamily: '',
      totalEnrolledIndividuals: '',
    });
  }

  function updateAllocationSituation(
    allocationReference: string,
    situation: Phase6PtcAllocationSituation,
  ) {
    const allocationBasis: Phase6PtcAllocationBasis = situation === 'married_filing_separately_situation_2'
      ? 'required_equal_split_situation_2'
      : situation === 'two_tax_families_situation_3'
        ? 'proportional_coverage_family_slcsp_situation_3'
        : 'agreed';
    updateAllocation(allocationReference, {
      allocationSituation: situation,
      allocationBasis,
      allocationPercentage: '',
      coveredIndividualsInTaxFamily: '',
      totalEnrolledIndividuals: '',
      otherTaxFamilyApplicableSlcspPremiumDollars: monthNames.map(() => ''),
    });
  }

  function updateOtherFamilySlcsp(allocationReference: string, monthIndex: number, value: string) {
    setForm((current) => ({
      ...current,
      sharedPolicyAllocations: current.sharedPolicyAllocations.map((allocation) => {
        if (allocation.allocationReference !== allocationReference) return allocation;
        return {
          ...allocation,
          otherTaxFamilyApplicableSlcspPremiumDollars: allocation.otherTaxFamilyApplicableSlcspPremiumDollars.map((amount, index) =>
            index === monthIndex ? value : amount,
          ),
        };
      }),
    }));
  }

  async function saveAdjudication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedClaimId || !sourceReady) return;
    const built = buildPhase6PtcReviewAdjudication(form, allocationSources);
    if (!built.success) {
      setFormErrors(built.errors);
      setNotice('');
      return;
    }
    setSaving(true);
    setFormErrors([]);
    setSourceError('');
    setNotice('');
    try {
      const response = await fetch('/api/ms-admin/tax-reviews/phase6-ptc-adjudications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ claimId: selectedClaimId, taxYear: 2025, adjudication: built.adjudication }),
      });
      const body = await readJson(response);
      if (!response.ok || !isRecord(body)) {
        const blockers = isRecord(body) && Array.isArray(body.blockers)
          ? body.blockers.filter((item): item is string => typeof item === 'string')
          : [];
        setFormErrors(blockers);
        throw new Error(errorText(body));
      }
      if (body.calculationPermitted !== false || body.verifiedFactCount !== 0) {
        throw new Error('The saved review returned an unexpected calculation permission.');
      }
      setReviewStatus('current');
      setNotice('The Form 8962 facts were saved to the append-only reviewer ledger. No tax amount was calculated or approved.');
      const revalidated = await loadCurrentAdjudication(selectedClaimId);
      if (revalidated) setNotice('The Form 8962 facts were saved and revalidated against current source evidence. Calculation remains disabled.');
    } catch (error) {
      setSourceError(error instanceof Error ? error.message : 'The Form 8962 review could not be saved.');
    } finally {
      setSaving(false);
    }
  }

  const unsupportedCase = form.alternativeCalculationForYearOfMarriageElected
    || form.healthReimbursementArrangementPresent
    || form.selfEmployedHealthInsuranceDeductionClaimed
    || form.nonLawfullyPresentCoveredIndividual;

  return (
    <section className="space-y-5" aria-labelledby="phase6-ptc-adjudication-title">
      <div className="space-y-2 rounded-xl border border-amber-300/50 bg-amber-50/60 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-100">
        <h2 id="phase6-ptc-adjudication-title" className="font-semibold">Independent review only</h2>
        <p>
          This screen records reviewed 2025 Form 8962 facts after the linked Form 1095-A statements pass the current source checks. It does not calculate a credit, determine a refund or balance due, or approve filing. The saved record always keeps calculation permission disabled.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="space-y-1.5">
          <label htmlFor="phase6-ptc-claim" className="text-sm font-medium">Current 2025 PTC claim</label>
          <select
            id="phase6-ptc-claim"
            className={controlClassName()}
            value={selectedClaimId}
            onChange={(event) => setSelectedClaimId(event.currentTarget.value)}
            disabled={queueLoading || claimOptions.length === 0}
          >
            <option value="">{queueLoading ? 'Loading current 2025 Form 1095-A claims…' : 'Choose a claim'}</option>
            {claimOptions.map((claim) => (
              <option key={claim.id} value={claim.id}>
                PTC claim {claim.id}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">Only current claims in the tax-reviewer Form 1095-A queue are selectable. The owner profile ID stays server-side, and self-review is rejected by the server.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => void loadQueue()} disabled={queueLoading}>
            {queueLoading ? 'Refreshing queue…' : 'Refresh queue'}
          </Button>
          {nextCursor ? (
            <Button type="button" variant="outline" onClick={() => void loadQueue(nextCursor, true)} disabled={queueLoading}>
              Load more profiles
            </Button>
          ) : null}
        </div>
      </div>

      {queueError ? <p role="alert" className="text-sm text-destructive">{queueError}</p> : null}
      {claimOptions.length === 0 && !queueLoading && !queueError ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          No current 2025 structured Form 1095-A claims are available in this reviewer queue.
        </p>
      ) : null}

      {selectedClaimId ? (
        <div className="space-y-2 rounded-lg border border-border p-3 text-sm" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">
              {recordLoading ? 'Checking source evidence…' : reviewStatus === 'current'
                ? 'Current adjudication loaded'
                : reviewStatus === 'stale'
                  ? 'Previous adjudication is stale; current source evidence passed'
                  : sourceReady ? 'Current source evidence passed; no adjudication is recorded' : 'Source evidence is not ready'}
            </p>
            <Button type="button" size="sm" variant="outline" onClick={() => void loadCurrentAdjudication(selectedClaimId)} disabled={recordLoading}>
              Recheck source evidence
            </Button>
          </div>
          {sourceError ? <p role="alert" className="text-destructive">{sourceError}</p> : null}
          {!sourceReady && !recordLoading ? (
            <p className="text-muted-foreground">
              Complete every required source comparison in the <Link className="underline" href="/ms-admin/tax-reviews">Form 1095-A source queue</Link>, then recheck. A source comparison does not establish eligibility or tax treatment.
            </p>
          ) : null}
        </div>
      ) : null}

      {selectedClaimId && sourceReady ? (
        <form className="space-y-5" onSubmit={saveAdjudication} noValidate>
          <FormSection title="Return and household facts" description="Enter the whole-dollar facts from the reviewed return and Form 8962 worksheets. Each verification box is a separate reviewer attestation.">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="phase6-filing-status" className="text-sm font-medium">Filing status</label>
                <select id="phase6-filing-status" className={controlClassName()} value={form.filingStatus} onChange={(event) => updateFilingStatus(event.currentTarget.value as Phase6PtcAdjudicationFormState['filingStatus'])}>
                  <option value="">Choose status</option>
                  <option value="single">Single</option>
                  <option value="married_jointly">Married filing jointly</option>
                  <option value="married_separately">Married filing separately</option>
                  <option value="head_of_household">Head of household</option>
                  <option value="qualifying_surviving_spouse">Qualifying surviving spouse</option>
                </select>
              </div>
              <div className="space-y-1.5">
              <label htmlFor="phase6-modified-agi" className="text-sm font-medium">Household income · Form 8962 line 3</label>
                <Input id="phase6-modified-agi" type="text" inputMode="numeric" pattern="-?[0-9]+" value={form.householdModifiedAgiDollars} onChange={(event) => updateForm('householdModifiedAgiDollars', event.currentTarget.value)} placeholder="Whole dollars" />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="phase6-family-size" className="text-sm font-medium">Tax family size · line 1</label>
                <Input id="phase6-family-size" type="text" inputMode="numeric" pattern="[0-9]+" value={form.taxFamilySize} onChange={(event) => updateForm('taxFamilySize', event.currentTarget.value)} placeholder="1–100" />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="phase6-poverty-area" className="text-sm font-medium">Poverty-line area · line 4</label>
                <select id="phase6-poverty-area" className={controlClassName()} value={form.povertyLineArea} onChange={(event) => updateForm('povertyLineArea', event.currentTarget.value as Phase6PtcAdjudicationFormState['povertyLineArea'])}>
                  <option value="">Choose area</option>
                  <option value="contiguous_us">48 contiguous states and D.C.</option>
                  <option value="alaska">Alaska</option>
                  <option value="hawaii">Hawaii</option>
                </select>
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <CheckField id="phase6-magi-verified" checked={form.householdModifiedAgiWorksheetVerified} label="I reconciled taxpayer/spouse modified AGI and any required dependent modified AGI through the required worksheets into line 3 household income." onChange={(value) => updateForm('householdModifiedAgiWorksheetVerified', value)} />
              <CheckField id="phase6-family-verified" checked={form.taxFamilySizeVerified} label="I verified tax-family membership and the line 1 family size." onChange={(value) => updateForm('taxFamilySizeVerified', value)} />
              <CheckField id="phase6-poverty-verified" checked={form.povertyLineAreaVerified} label="I verified the poverty-line area using residence and joint-filer rules." onChange={(value) => updateForm('povertyLineAreaVerified', value)} />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="phase6-applicable-taxpayer" className="text-sm font-medium">Applicable taxpayer eligibility finding</label>
                <select id="phase6-applicable-taxpayer" className={controlClassName()} value={form.applicableTaxpayerEligible} onChange={(event) => updateForm('applicableTaxpayerEligible', event.currentTarget.value as Phase6PtcAdjudicationFormState['applicableTaxpayerEligible'])}>
                  <option value="">Resolve eligibility</option>
                  <option value="yes">Eligible</option>
                  <option value="no">Not eligible</option>
                </select>
              </div>
              <CheckField id="phase6-applicable-verified" checked={form.applicableTaxpayerEligibilityVerified} label="I reviewed household income, tax-family, lawful-presence, coverage, and marital-status eligibility tests." onChange={(value) => updateForm('applicableTaxpayerEligibilityVerified', value)} />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="phase6-below-poverty-path" className="text-sm font-medium">Below-100%-of-poverty eligibility path, if applicable</label>
                <select id="phase6-below-poverty-path" className={controlClassName()} value={form.belowPovertyLineEligibilityPath} onChange={(event) => updateForm('belowPovertyLineEligibilityPath', event.currentTarget.value as Phase6PtcAdjudicationFormState['belowPovertyLineEligibilityPath'])}>
                  <option value="">Not applicable / not asserted</option>
                  <option value="marketplace_estimated_income_at_least_100_percent">Marketplace estimated income was at least 100% of poverty</option>
                  <option value="lawfully_present_not_medicaid_eligible">Lawfully present and ineligible for Medicaid due to immigration status</option>
                </select>
              </div>
              {form.belowPovertyLineEligibilityPath ? (
                <CheckField id="phase6-below-poverty-verified" checked={form.belowPovertyLineEligibilityVerified} label="I verified the selected below-poverty-line eligibility path." onChange={(value) => updateForm('belowPovertyLineEligibilityVerified', value)} />
              ) : null}
            </div>
          </FormSection>

          {form.filingStatus === 'married_separately' ? (
            <FormSection title="Married-filing-separately Exception 2 review" description="Exception 2 requires the living-apart, domestic-abuse or spousal-abandonment, certification, and prior-use conditions. The exception is part of the eligibility review, not a status override.">
              <CheckField id="phase6-mfs-exception-reviewed" checked={form.mfsException2ReviewVerified} label="I independently reviewed all Form 8962 Exception 2 conditions." onChange={(value) => updateForm('mfsException2ReviewVerified', value)} />
              <div className="grid gap-4 md:grid-cols-2">
                <CheckField id="phase6-mfs-living-apart" checked={form.mfsLivingApartWhenReturnFiled} label="The spouses lived apart when the return is filed." onChange={(value) => updateForm('mfsLivingApartWhenReturnFiled', value)} />
                <div className="space-y-1.5">
                  <label htmlFor="phase6-mfs-exception-basis" className="text-sm font-medium">Exception basis</label>
                  <select id="phase6-mfs-exception-basis" className={controlClassName()} value={form.mfsExceptionBasis} onChange={(event) => updateForm('mfsExceptionBasis', event.currentTarget.value as Phase6PtcAdjudicationFormState['mfsExceptionBasis'])}>
                    <option value="none">No qualifying basis</option>
                    <option value="domestic_abuse">Domestic abuse</option>
                    <option value="spousal_abandonment">Spousal abandonment</option>
                  </select>
                </div>
                <CheckField id="phase6-mfs-certification" checked={form.mfsForm8962CertificationMade} label="The Form 8962 Exception 2 certification is made." onChange={(value) => updateForm('mfsForm8962CertificationMade', value)} />
                <CheckField id="phase6-mfs-history-verified" checked={form.mfsPriorUseHistoryVerified} label="I verified the prior three-year Exception 2 use history." onChange={(value) => updateForm('mfsPriorUseHistoryVerified', value)} />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {priorTaxYears.map((year, index) => (
                  <CheckField
                    key={year}
                    id={`phase6-mfs-prior-use-${year}`}
                    checked={form.mfsPriorUseHistory[index] ?? false}
                    label={`Exception 2 was used for tax year ${year}.`}
                    onChange={(value) => updatePriorUse(index, value)}
                  />
                ))}
              </div>
            </FormSection>
          ) : null}

          <FormSection title="Form 1095-A reconciliation and coverage findings" description="A and C monthly totals are checked against active original/corrected statements. Column B is the reviewer-entered applicable SLCSP amount and requires separate source and coverage-family analysis.">
            <div className="grid gap-3 md:grid-cols-2">
              <CheckField id="phase6-marketplace-reconciled" checked={form.marketplaceStatementsReconciled} label="I reconciled all submitted Marketplace statements, including corrections and voids, against the reviewed tax and coverage family." onChange={(value) => updateForm('marketplaceStatementsReconciled', value)} />
              <CheckField id="phase6-coverage-verified" checked={form.coverageEligibilityAndPremiumPaymentVerified} label="I reviewed qualified-plan coverage, monthly coverage, minimum-essential-coverage, employer/Medicaid eligibility, and premium-payment requirements." onChange={(value) => updateForm('coverageEligibilityAndPremiumPaymentVerified', value)} />
            </div>
            <div className="max-w-2xl space-y-1.5">
              <label className="text-sm font-medium" htmlFor="phase6-shared-policy">Does a policy require allocation under Form 8962 Part IV?</label>
              <select id="phase6-shared-policy" className={controlClassName()} value={form.sharedPolicyAllocationPresent ? 'yes' : 'no'} onChange={(event) => updateSharedPolicyAllocationPresent(event.currentTarget.value === 'yes')}>
                <option value="no">No shared-policy allocation</option>
                <option value="yes">Yes, allocation is required</option>
              </select>
            </div>
            {form.sharedPolicyAllocationPresent ? (
              <div className="space-y-4 rounded-lg border border-border p-3">
                <p className="text-sm text-muted-foreground">
                  Each Part IV row must identify one active Form 1095-A statement and an inclusive month range. Columns A, B, and C for those months are copied from that statement; review the other tax family’s SLCSP separately when Situation 3 applies.
                </p>
                {allocationSourceOptions.length === 0 ? (
                  <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
                    No active Form 1095-A statement with a reviewed policy-number fingerprint is available for allocation. The reviewer cannot save a shared-policy finding until that source is current and reviewed.
                  </p>
                ) : null}
                <CheckField
                  id="phase6-shared-policy-facts-verified"
                  checked={form.sharedPolicyAllocationFactsVerified}
                  label="I independently reviewed the applicable Form 8962 situation, the tax-family facts, and the allocation method for every row."
                  onChange={(value) => updateForm('sharedPolicyAllocationFactsVerified', value)}
                />
                <div className="space-y-4">
                  {form.sharedPolicyAllocations.map((allocation, allocationIndex) => {
                    const selectedSource = allocationSourceOptions.find(
                      (source) => source.statementRecordKey === allocation.policyStatementRecordKey,
                    );
                    const basisOptions = allocationBasesForSituation(allocation.allocationSituation);
                    const firstMonth = Number(allocation.firstMonth);
                    const lastMonth = Number(allocation.lastMonth);

                    return (
                      <fieldset key={allocation.allocationReference} className="space-y-4 rounded-lg border border-border p-3">
                        <legend className="px-1 text-sm font-semibold">Part IV allocation {allocationIndex + 1}</legend>
                        <div className="grid gap-3 md:grid-cols-2">
                          <div className="space-y-1.5">
                            <label className="text-sm font-medium" htmlFor={`phase6-allocation-source-${allocation.allocationReference}`}>Active Form 1095-A statement</label>
                            <select
                              id={`phase6-allocation-source-${allocation.allocationReference}`}
                              className={controlClassName()}
                              value={allocation.policyStatementRecordKey}
                              onChange={(event) => updateAllocation(allocation.allocationReference, { policyStatementRecordKey: event.currentTarget.value })}
                            >
                              <option value="">Choose reviewed statement</option>
                              {allocationSourceOptions.map((source) => (
                                <option key={source.statementRecordKey} value={source.statementRecordKey}>{source.label}</option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-sm font-medium" htmlFor={`phase6-allocation-situation-${allocation.allocationReference}`}>Allocation situation</label>
                            <select
                              id={`phase6-allocation-situation-${allocation.allocationReference}`}
                              className={controlClassName()}
                              value={allocation.allocationSituation}
                              onChange={(event) => updateAllocationSituation(allocation.allocationReference, event.currentTarget.value as Phase6PtcAllocationSituation)}
                            >
                              {allocationSituationsForFilingStatus(form.filingStatus).map((situation) => (
                                <option key={situation.value} value={situation.value}>{situation.label}</option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-sm font-medium" htmlFor={`phase6-allocation-basis-${allocation.allocationReference}`}>Allocation method</label>
                            <select
                              id={`phase6-allocation-basis-${allocation.allocationReference}`}
                              className={controlClassName()}
                              value={allocation.allocationBasis}
                              onChange={(event) => updateAllocationBasis(allocation.allocationReference, event.currentTarget.value as Phase6PtcAllocationBasis)}
                            >
                              {basisOptions.map((basis) => (
                                <option key={basis.value} value={basis.value}>{basis.label}</option>
                              ))}
                            </select>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                              <label className="text-sm font-medium" htmlFor={`phase6-allocation-first-${allocation.allocationReference}`}>First month</label>
                              <Input id={`phase6-allocation-first-${allocation.allocationReference}`} type="text" inputMode="numeric" pattern="(?:[1-9]|1[0-2])" value={allocation.firstMonth} onChange={(event) => updateAllocation(allocation.allocationReference, { firstMonth: event.currentTarget.value })} />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-sm font-medium" htmlFor={`phase6-allocation-last-${allocation.allocationReference}`}>Last month</label>
                              <Input id={`phase6-allocation-last-${allocation.allocationReference}`} type="text" inputMode="numeric" pattern="(?:[1-9]|1[0-2])" value={allocation.lastMonth} onChange={(event) => updateAllocation(allocation.allocationReference, { lastMonth: event.currentTarget.value })} />
                            </div>
                          </div>
                        </div>

                        {allocation.allocationBasis === 'agreed' ? (
                          <div className="max-w-sm space-y-1.5">
                            <label className="text-sm font-medium" htmlFor={`phase6-allocation-percent-${allocation.allocationReference}`}>Agreed share allocated to this tax family (%)</label>
                            <Input id={`phase6-allocation-percent-${allocation.allocationReference}`} type="text" inputMode="numeric" pattern="(?:100|[0-9]{1,2})" value={allocation.allocationPercentage} onChange={(event) => updateAllocation(allocation.allocationReference, { allocationPercentage: event.currentTarget.value })} placeholder="0–100" />
                          </div>
                        ) : null}

                        {allocation.allocationBasis === 'proportional_enrolled_individuals' ? (
                          <div className="grid gap-3 md:grid-cols-2">
                            <div className="space-y-1.5">
                              <label className="text-sm font-medium" htmlFor={`phase6-allocation-family-count-${allocation.allocationReference}`}>Enrolled people in this tax family</label>
                              <Input id={`phase6-allocation-family-count-${allocation.allocationReference}`} type="text" inputMode="numeric" pattern="[0-9]+" value={allocation.coveredIndividualsInTaxFamily} onChange={(event) => updateAllocation(allocation.allocationReference, { coveredIndividualsInTaxFamily: event.currentTarget.value })} />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-sm font-medium" htmlFor={`phase6-allocation-total-count-${allocation.allocationReference}`}>Total people enrolled in the policy</label>
                              <Input id={`phase6-allocation-total-count-${allocation.allocationReference}`} type="text" inputMode="numeric" pattern="[0-9]+" value={allocation.totalEnrolledIndividuals} onChange={(event) => updateAllocation(allocation.allocationReference, { totalEnrolledIndividuals: event.currentTarget.value })} />
                            </div>
                          </div>
                        ) : null}

                        {allocation.allocationSituation === 'two_tax_families_situation_3' ? (
                          <div className="space-y-2">
                            <p className="text-sm font-medium">Other tax family’s applicable SLCSP for allocated months</p>
                            <p className="text-xs text-muted-foreground">Enter the separately reviewed monthly amount from the Form 8962 Part IV instructions. This value is not on the selected Form 1095-A and remains a reviewer finding.</p>
                            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                              {monthNames.map((monthName, monthIndex) => (
                                monthIndex + 1 >= firstMonth && monthIndex + 1 <= lastMonth ? (
                                  <div key={monthName} className="space-y-1">
                                    <label className="text-xs font-medium" htmlFor={`phase6-allocation-slscp-${allocation.allocationReference}-${monthIndex + 1}`}>{monthName}</label>
                                    <Input
                                      id={`phase6-allocation-slscp-${allocation.allocationReference}-${monthIndex + 1}`}
                                      type="text"
                                      inputMode="numeric"
                                      pattern="[0-9]+"
                                      value={allocation.otherTaxFamilyApplicableSlcspPremiumDollars[monthIndex] ?? ''}
                                      onChange={(event) => updateOtherFamilySlcsp(allocation.allocationReference, monthIndex, event.currentTarget.value)}
                                      placeholder="Whole dollars"
                                    />
                                  </div>
                                ) : null
                              ))}
                            </div>
                          </div>
                        ) : null}

                        {selectedSource ? (
                          <div className="overflow-x-auto rounded-md border border-border">
                            <table className="w-full min-w-[520px] border-collapse text-xs">
                              <caption className="sr-only">Selected Form 1095-A source amounts for allocation {allocationIndex + 1}</caption>
                              <thead className="bg-muted/50 text-left"><tr><th scope="col" className="p-2">Month</th><th scope="col" className="p-2">Column A · enrollment premiums</th><th scope="col" className="p-2">Column B · SLCSP</th><th scope="col" className="p-2">Column C · advance PTC</th></tr></thead>
                              <tbody>
                                {selectedSource.monthlyAmounts.map((sourceMonth, sourceIndex) => (
                                  sourceMonth.month >= firstMonth && sourceMonth.month <= lastMonth ? (
                                    <tr key={sourceMonth.month} className="border-t border-border">
                                      <th scope="row" className="p-2 font-medium">{monthNames[sourceIndex]}</th>
                                      <td className="p-2">{sourceMonth.columnAEnrollmentPremiumDollars ?? 'Not reported'}</td>
                                      <td className="p-2">{sourceMonth.columnBSLCSPPremiumDollars ?? 'Not reported'}</td>
                                      <td className="p-2">{sourceMonth.columnCAdvancePremiumTaxCreditDollars ?? 'Not reported'}</td>
                                    </tr>
                                  ) : null
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : null}
                        <div className="flex justify-end">
                          <Button type="button" variant="outline" onClick={() => removeAllocation(allocation.allocationReference)}>Remove allocation</Button>
                        </div>
                      </fieldset>
                    );
                  })}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={allocationSourceOptions.length === 0 || form.sharedPolicyAllocations.length >= 4}
                  onClick={() => setForm((current) => ({
                    ...current,
                    sharedPolicyAllocations: [...current.sharedPolicyAllocations, createAllocationForFilingStatus(current.filingStatus)],
                  }))}
                >Add another Part IV allocation</Button>
              </div>
            ) : null}
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <caption className="sr-only">Twelve Form 8962 monthly amounts in whole dollars</caption>
                <thead className="bg-muted/50 text-left">
                  <tr>
                    <th scope="col" className="p-2">Month</th>
                    <th scope="col" className="p-2">Column (a) · enrollment premiums</th>
                    <th scope="col" className="p-2">Column (b) · applicable SLCSP</th>
                    <th scope="col" className="p-2">Column (f) · advance PTC</th>
                  </tr>
                </thead>
                <tbody>
                  {form.monthlyAmounts.map((entry, index) => (
                    <tr key={entry.month} className="border-t border-border">
                      <th scope="row" className="whitespace-nowrap p-2 font-medium">{monthNames[index]}</th>
                      <td className="p-2"><Input aria-label={`${monthNames[index]} Form 8962 enrollment premiums`} type="text" inputMode="numeric" pattern="[0-9]+" value={entry.enrollmentPremiumDollars} onChange={(event) => updateMonth(index, 'enrollmentPremiumDollars', event.currentTarget.value)} /></td>
                      <td className="p-2"><Input aria-label={`${monthNames[index]} Form 8962 applicable SLCSP`} type="text" inputMode="numeric" pattern="[0-9]+" value={entry.applicableSlcspDollars} onChange={(event) => updateMonth(index, 'applicableSlcspDollars', event.currentTarget.value)} /></td>
                      <td className="p-2"><Input aria-label={`${monthNames[index]} Form 8962 advance PTC`} type="text" inputMode="numeric" pattern="[0-9]+" value={entry.advancePremiumTaxCreditDollars} onChange={(event) => updateMonth(index, 'advancePremiumTaxCreditDollars', event.currentTarget.value)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <CheckField id="phase6-monthly-verified" checked={form.monthlyAmountsVerified} label="I reviewed each month in order and entered the Form 8962 values in whole dollars." onChange={(value) => updateForm('monthlyAmountsVerified', value)} />
          </FormSection>

          <FormSection title="Other Form 8962 coordination findings" description="A yes answer for any of these items is outside the currently supported adjudication scope and prevents saving this case in this ledger.">
            <div className="grid gap-3 md:grid-cols-2">
              <CheckField id="phase6-year-marriage" checked={form.alternativeCalculationForYearOfMarriageElected} label="The alternative calculation for the year of marriage is elected." onChange={(value) => updateForm('alternativeCalculationForYearOfMarriageElected', value)} />
              <CheckField id="phase6-hra" checked={form.healthReimbursementArrangementPresent} label="A QSEHRA or ICHRA arrangement requires review." onChange={(value) => updateForm('healthReimbursementArrangementPresent', value)} />
              <CheckField id="phase6-sehi" checked={form.selfEmployedHealthInsuranceDeductionClaimed} label="A self-employed health-insurance deduction is claimed." onChange={(value) => updateForm('selfEmployedHealthInsuranceDeductionClaimed', value)} />
              <CheckField id="phase6-nonlawfully-present" checked={form.nonLawfullyPresentCoveredIndividual} label="The policy covers a non-lawfully-present individual." onChange={(value) => updateForm('nonLawfullyPresentCoveredIndividual', value)} />
            </div>
          </FormSection>

          {formErrors.length > 0 ? (
            <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              <p className="font-medium">The Form 8962 facts are incomplete or outside the reviewed scope.</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">{formErrors.map((item) => <li key={item}>{item}</li>)}</ul>
            </div>
          ) : null}
          {notice ? <p role="status" className="rounded-lg border border-border bg-muted/30 p-3 text-sm">{notice}</p> : null}
          {unsupportedCase ? <p className="text-sm font-medium text-destructive">The selected facts are unsupported in this ledger. No reviewer adjudication can be saved for this case.</p> : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={saving || recordLoading || !sourceReady || unsupportedCase}>
              {saving ? 'Saving review…' : 'Save reviewed Form 8962 facts'}
            </Button>
            <p className="text-sm text-muted-foreground">Rechecking reloads the latest saved facts and discards unsaved edits. Saving records an append-only reviewer fact package; it does not produce or authorize a tax calculation.</p>
          </div>
        </form>
      ) : null}
    </section>
  );
}
