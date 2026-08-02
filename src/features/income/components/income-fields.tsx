'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { INCOME_TYPE_OPTIONS } from '../constants';
import type { IncomeEntry, IncomeType } from '../types';

function dollars(cents: number | null | undefined) {
  return cents == null ? '' : (cents / 100).toFixed(2);
}

function metadataString(item: IncomeEntry | undefined, key: string) {
  const value = item?.metadata[key];
  return typeof value === 'string' ? value : '';
}

function metadataCents(item: IncomeEntry | undefined, key: string) {
  const value = item?.metadata[key];
  return typeof value === 'number' && Number.isFinite(value) ? dollars(value) : '';
}

/**
 * A client component is intentional here: income classification changes the
 * legal facts that must be captured, so the form changes immediately when a
 * taxpayer changes category rather than submitting a one-size-fits-all row.
 */
export function IncomeFields({
  item,
  prefix,
}: {
  item?: IncomeEntry;
  prefix: string;
}) {
  const [incomeType, setIncomeType] = useState<IncomeType>(item?.incomeType ?? '1099_nec');
  const needsCapitalAssetDetails = incomeType === 'stock_gains' || incomeType === 'stock_losses' || incomeType === 'crypto';

  return (
    <>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-type`}>Classification</Label>
        <select
          id={`${prefix}-type`}
          name="income_type"
          value={incomeType}
          onChange={(event) => setIncomeType(event.target.value as IncomeType)}
          required
          className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {INCOME_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-amount`}>
          {needsCapitalAssetDetails ? 'Reported gain/loss amount (reconciliation only) ($)' : 'Gross amount ($)'}
        </Label>
        <Input id={`${prefix}-amount`} name="amount" type="number" min="0" step="0.01" defaultValue={dollars(item?.amountCents)} required />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-payer`}>Payer or employer</Label>
        <Input id={`${prefix}-payer`} name="payer_name" maxLength={180} defaultValue={item?.payerName ?? ''} placeholder="Acme Inc." />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-state`}>Income state</Label>
        <Input id={`${prefix}-state`} name="state_code" maxLength={2} defaultValue={item?.stateCode ?? ''} placeholder="CA" className="uppercase" />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-federal`}>Federal withholding ($)</Label>
        <Input id={`${prefix}-federal`} name="federal_withheld" type="number" min="0" step="0.01" defaultValue={dollars(item?.federalTaxWithheldCents)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-state-withheld`}>State withholding ($)</Label>
        <Input id={`${prefix}-state-withheld`} name="state_withheld" type="number" min="0" step="0.01" defaultValue={dollars(item?.stateTaxWithheldCents)} />
      </div>

      {incomeType === '1099_k' && (
        <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 sm:col-span-2">
          <label className="flex items-start gap-2 text-sm text-muted-foreground">
            <input
              name="is_business_activity"
              type="checkbox"
              defaultChecked={item?.metadata.isBusinessActivity === true}
              className="mt-0.5 size-4 rounded border-input"
            />
            <span><span className="font-medium text-foreground">This 1099-K is business activity.</span> Confirm only if it belongs to your freelance, creator, influencer, or store activity and is not duplicated elsewhere.</span>
          </label>
        </div>
      )}

      {(incomeType === '1099_misc' || incomeType === 'other') && (
        <div className="space-y-2 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 sm:col-span-2">
          <Label htmlFor={`${prefix}-tax-treatment`}>Tax treatment</Label>
          <select
            id={`${prefix}-tax-treatment`}
            name="tax_treatment"
            defaultValue={metadataString(item, 'taxTreatment')}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="">Choose a treatment</option>
            <option value="business">Business / Schedule C</option>
            <option value="rental">Rental activity</option>
            <option value="royalty">Royalty income</option>
            <option value="interest">Interest income</option>
            <option value="prize">Prize, award, or other income</option>
          </select>
          <p className="text-xs text-muted-foreground">A 1099-MISC is not automatically self-employment income. The tax engine blocks a liability until this is explicit.</p>
        </div>
      )}

      {needsCapitalAssetDetails && (
        <div className="grid gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 sm:col-span-2 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor={`${prefix}-holding-period`}>Holding period</Label>
            <select id={`${prefix}-holding-period`} name="holding_period" defaultValue={metadataString(item, 'holdingPeriod')} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
              <option value="">Choose</option><option value="short_term">One year or less</option><option value="long_term">More than one year</option>
            </select>
          </div>
          <div className="space-y-2"><Label htmlFor={`${prefix}-proceeds`}>Sale proceeds ($)</Label><Input id={`${prefix}-proceeds`} name="proceeds" type="number" min="0" step="0.01" defaultValue={metadataCents(item, 'proceedsCents')} /></div>
          <div className="space-y-2"><Label htmlFor={`${prefix}-basis`}>Cost basis ($)</Label><Input id={`${prefix}-basis`} name="cost_basis" type="number" min="0" step="0.01" defaultValue={metadataCents(item, 'costBasisCents')} /></div>
          <p className="text-xs text-muted-foreground sm:col-span-3">Transaction details are required for short/long-term treatment and Form 8949 review. Wash-sale and lot-level imports remain a review boundary.</p>
        </div>
      )}

      {incomeType === 'rental' && (
        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground sm:col-span-2">
          Rental income needs property basis, land value, placed-in-service date, personal-use days, and expenses. Complete the Rental Properties profile before relying on a liability amount.
        </div>
      )}

      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor={`${prefix}-description`}>Description</Label>
        <Input id={`${prefix}-description`} name="description" maxLength={300} defaultValue={item?.description ?? ''} placeholder="Optional note or source detail" />
      </div>
      <div className="flex items-center gap-2 sm:col-span-2">
        <input id={`${prefix}-recurring`} name="is_recurring" type="checkbox" defaultChecked={item?.isRecurring ?? false} className="size-4 rounded border-input" />
        <Label htmlFor={`${prefix}-recurring`} className="font-normal">This income recurs</Label>
        <select aria-label="Recurring frequency" name="recurring_frequency" defaultValue={item?.recurringFrequency ?? 'monthly'} className="ml-auto h-9 rounded-md border border-input bg-background px-2 text-sm">
          <option value="weekly">Weekly</option><option value="biweekly">Every two weeks</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="annual">Annual</option>
        </select>
      </div>
    </>
  );
}
