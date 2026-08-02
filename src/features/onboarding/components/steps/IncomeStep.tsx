'use client';

import { useFormContext, useFieldArray } from 'react-hook-form';
import { DollarSign, Plus, Trash2, ShieldAlert, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { OnboardingFormRawData } from '../../schemas';

const INCOME_TYPES = [
  { value: '1099_nec', label: 'Freelancer / Independent Contractor (1099-NEC)' },
  { value: '1099_k', label: 'Influencer or Creator Payments (1099-K)' },
  { value: 'self_employment', label: 'Creator / Cash Business Income' },
  { value: 'w2', label: 'W-2 Wages (Employment)' },
  { value: 'rental', label: 'Rental Income' },
  { value: 'interest', label: 'Interest Income (1099-INT)' },
  { value: 'dividends_ordinary', label: 'Ordinary Dividends (1099-DIV)' },
  { value: 'dividends_qualified', label: 'Qualified Dividends (1099-DIV)' },
  { value: 'crypto', label: 'Cryptocurrency Transactions' },
  { value: 'stock_gains', label: 'Stock Capital Gains' },
  { value: 'stock_losses', label: 'Stock Capital Losses' },
  { value: 'unemployment', label: 'Unemployment Compensation (1099-G)' },
  { value: 'retirement_distribution', label: 'Retirement/Pension (1099-R)' },
  { value: 'social_security', label: 'Social Security Benefits' },
  { value: 'other', label: 'Other Miscellaneous Income' },
];

const US_STATES = [
  { code: 'AL', name: 'Alabama' }, { code: 'AK', name: 'Alaska' }, { code: 'AZ', name: 'Arizona' },
  { code: 'AR', name: 'Arkansas' }, { code: 'CA', name: 'California' }, { code: 'CO', name: 'Colorado' },
  { code: 'CT', name: 'Connecticut' }, { code: 'DE', name: 'Delaware' }, { code: 'FL', name: 'Florida' },
  { code: 'GA', name: 'Georgia' }, { code: 'HI', name: 'Hawaii' }, { code: 'ID', name: 'Idaho' },
  { code: 'IL', name: 'Illinois' }, { code: 'IN', name: 'Indiana' }, { code: 'IA', name: 'Iowa' },
  { code: 'KS', name: 'Kansas' }, { code: 'KY', name: 'Kentucky' }, { code: 'LA', name: 'Louisiana' },
  { code: 'ME', name: 'Maine' }, { code: 'MD', name: 'Maryland' }, { code: 'MA', name: 'Massachusetts' },
  { code: 'MI', name: 'Michigan' }, { code: 'MN', name: 'Minnesota' }, { code: 'MS', name: 'Mississippi' },
  { code: 'MO', name: 'Missouri' }, { code: 'MT', name: 'Montana' }, { code: 'NE', name: 'Nebraska' },
  { code: 'NV', name: 'Nevada' }, { code: 'NH', name: 'New Hampshire' }, { code: 'NJ', name: 'New Jersey' },
  { code: 'NM', name: 'New Mexico' }, { code: 'NY', name: 'New York' }, { code: 'NC', name: 'North Carolina' },
  { code: 'ND', name: 'North Dakota' }, { code: 'OH', name: 'Ohio' }, { code: 'OK', name: 'Oklahoma' },
  { code: 'OR', name: 'Oregon' }, { code: 'PA', name: 'Pennsylvania' }, { code: 'RI', name: 'Rhode Island' },
  { code: 'SC', name: 'South Carolina' }, { code: 'SD', name: 'South Dakota' }, { code: 'TN', name: 'Tennessee' },
  { code: 'TX', name: 'Texas' }, { code: 'UT', name: 'Utah' }, { code: 'VT', name: 'Vermont' },
  { code: 'VA', name: 'Virginia' }, { code: 'WA', name: 'Washington' }, { code: 'WV', name: 'West Virginia' },
  { code: 'WI', name: 'Wisconsin' }, { code: 'WY', name: 'Wyoming' }
];

export function IncomeStep() {
  const {
    control,
    register,
    watch,
    setValue,
  } = useFormContext<OnboardingFormRawData>();

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'income.sources',
  });

  const sources = watch('income.sources') || [];

  const handleAddSource = () => {
    append({
      id: crypto.randomUUID(),
      businessProfileId: null,
      incomeType: '1099_nec',
      payerName: '',
      amountCents: 0,
      federalTaxWithheldCents: 0,
      stateTaxWithheldCents: 0,
      currency: 'USD',
      stateCode: 'CA',
      locality: null,
      isRecurring: false,
      recurringFrequency: 'annual',
      taxYearEarned: 2026,
      description: '',
      dataSource: 'user_entered',
      confidenceScore: 1.0,
      sortOrder: sources.length,
      metadata: {},
    } as Parameters<typeof append>[0]);
  };

  return (
    <div className="flex flex-col py-6 sm:py-10 max-w-xl mx-auto">
      <div className="mb-8">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <DollarSign className="h-6 w-6 text-primary" /> Income Sources
        </h2>
        <p className="text-muted-foreground mt-2">
          Enter all sources of income for the tax year. Add employment wages (W-2), self-employment earnings (1099), investments, interest, or other income.
        </p>
      </div>

      <div className="space-y-6">
        {fields.length === 0 ? (
          <div className="text-center py-10 border-2 border-dashed border-border rounded-3xl p-6 bg-card">
            <Sparkles className="h-10 w-10 text-muted-foreground/60 mx-auto mb-3" />
            <h3 className="font-semibold text-lg text-foreground">No income sources added</h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-xs mx-auto">
              Please add at least one income source to help us estimate your tax bracket and write-offs.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={handleAddSource}
              className="mt-4 rounded-full border-primary text-primary hover:bg-primary/5"
            >
              <Plus className="h-4 w-4 mr-1" /> Add Income Source
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            {fields.map((field, index) => {
              const isRecurring = watch(`income.sources.${index}.isRecurring`);
              const incomeType = watch(`income.sources.${index}.incomeType`);
              const needsCapitalAssetDetails = incomeType === 'stock_gains' || incomeType === 'stock_losses' || incomeType === 'crypto';

              return (
                <div
                  key={field.id}
                  className="p-5 border border-border rounded-2xl bg-card space-y-4 shadow-sm relative transition-all hover:shadow-md"
                >
                  <div className="flex justify-between items-center border-b border-border pb-3">
                    <span className="font-semibold text-sm text-primary">Income Source #{index + 1}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => remove(index)}
                      className="text-destructive hover:text-destructive hover:bg-destructive/10 rounded-full h-8 w-8 p-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Income Type</label>
                      <select
                        {...register(`income.sources.${index}.incomeType` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        {INCOME_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Payer / Source Name</label>
                      <input
                        type="text"
                        {...register(`income.sources.${index}.payerName` as const)}
                        placeholder="e.g. Acme Corp, Client X"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>
                  </div>

                  <IncomeTypeSpecificFields index={index} incomeType={incomeType} />

                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">
                        {needsCapitalAssetDetails ? 'Reported gain/loss (reconciliation only)' : 'Amount (USD)'}
                      </label>
                      <input
                        type="number"
                        placeholder="0.00"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setValue(`income.sources.${index}.amountCents`, isNaN(val) ? 0 : Math.round(val * 100));
                        }}
                        defaultValue={watch(`income.sources.${index}.amountCents`) ? (watch(`income.sources.${index}.amountCents`) ?? 0) / 100 : ''}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Fed Tax Withheld</label>
                      <input
                        type="number"
                        placeholder="0.00"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setValue(`income.sources.${index}.federalTaxWithheldCents`, isNaN(val) ? 0 : Math.round(val * 100));
                        }}
                        defaultValue={watch(`income.sources.${index}.federalTaxWithheldCents`) ? (watch(`income.sources.${index}.federalTaxWithheldCents`) ?? 0) / 100 : ''}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">State Tax Withheld</label>
                      <input
                        type="number"
                        placeholder="0.00"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setValue(`income.sources.${index}.stateTaxWithheldCents`, isNaN(val) ? 0 : Math.round(val * 100));
                        }}
                        defaultValue={watch(`income.sources.${index}.stateTaxWithheldCents`) ? (watch(`income.sources.${index}.stateTaxWithheldCents`) ?? 0) / 100 : ''}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">State Earned In</label>
                      <select
                        {...register(`income.sources.${index}.stateCode` as const)}
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                      >
                        <option value="">None / Federal only</option>
                        {US_STATES.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.name} ({s.code})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Recurring Details */}
                  <div className="grid grid-cols-2 gap-3 pt-2 bg-muted/30 p-3 rounded-xl border border-border">
                    <label className="flex items-center gap-2 cursor-pointer col-span-2">
                      <input
                        type="checkbox"
                        {...register(`income.sources.${index}.isRecurring` as const)}
                        className="h-4 w-4 rounded border-gray-300 text-primary"
                      />
                      <span className="text-xs font-medium text-foreground">This is recurring income (salary, monthly retainer, rental, etc.)</span>
                    </label>

                    {isRecurring && (
                      <div className="space-y-1 col-span-2 pt-1 border-t border-border mt-1">
                        <label className="text-xs font-semibold text-muted-foreground">Frequency</label>
                        <select
                          {...register(`income.sources.${index}.recurringFrequency` as const)}
                          className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        >
                          <option value="weekly">Weekly</option>
                          <option value="biweekly">Bi-Weekly</option>
                          <option value="monthly">Monthly</option>
                          <option value="quarterly">Quarterly</option>
                          <option value="annual">Annually</option>
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                onClick={handleAddSource}
                className="w-full sm:w-auto rounded-full py-4 border-dashed border-2 hover:bg-muted"
              >
                <Plus className="h-4 w-4 mr-1" /> Add Another Income Source
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="p-3 bg-primary/5 rounded-xl flex items-start gap-2 border border-primary/10 mt-6">
        <ShieldAlert className="h-4 w-4 text-primary shrink-0 mt-0.5" />
        <p className="text-xs text-muted-foreground">
          Self-employment and W-2 income are treated differently for FICA (Social Security & Medicare) taxes. Correctly designating your income type lets us optimize your self-employment tax calculations.
        </p>
      </div>
    </div>
  );
}

function dollarsFromCents(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value) && value !== 0
    ? String(value / 100)
    : '';
}

/**
 * These inputs collect the legal facts that change income treatment. A label
 * alone is not enough: 1099-K, 1099-MISC, capital assets, and digital assets
 * can each map to a different tax result.
 */
function IncomeTypeSpecificFields({
  index,
  incomeType,
}: {
  index: number;
  incomeType: string | undefined;
}) {
  const { register, setValue, watch } = useFormContext<OnboardingFormRawData>();
  const metadata = watch(`income.sources.${index}.metadata` as const) as Record<string, unknown> | undefined;
  const setMetadataValue = (key: string, value: unknown) => {
    const setUnknownField = setValue as unknown as (
      name: string,
      fieldValue: unknown,
      options: { shouldDirty: boolean; shouldValidate: boolean },
    ) => void;
    setUnknownField(`income.sources.${index}.metadata.${key}`, value, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  if (incomeType === '1099_nec' || incomeType === 'self_employment') {
    return (
      <div className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-3 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">Business income detected.</span>{' '}
        Continue to the Business Profile step to confirm your entity, activity, home-office, and QBI facts. Taxlyo will not assume that a 1099 is an S-corp or partnership allocation.
      </div>
    );
  }

  if (incomeType === '1099_k') {
    return (
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-3 text-xs text-muted-foreground space-y-2">
        <label className="flex items-start gap-2 cursor-pointer">
          <input
            type="checkbox"
            {...register(`income.sources.${index}.metadata.isBusinessActivity` as const)}
            className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary"
          />
          <span>
            <span className="font-semibold text-foreground">This 1099-K is business activity.</span>{' '}
            Confirm this only when it represents your creator, influencer, freelance, or store sales rather than a personal payment.
          </span>
        </label>
        <p>Do not enter the same receipts again as a 1099-NEC or cash-business source. Taxlyo will flag an unconfirmed 1099-K instead of assuming its tax treatment.</p>
      </div>
    );
  }

  if (incomeType === '1099_misc' || incomeType === 'other') {
    return (
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label className="text-xs font-semibold text-muted-foreground">How should this income be treated?</label>
          <select
            {...register(`income.sources.${index}.metadata.taxTreatment` as const)}
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">Choose a treatment</option>
            <option value="business">Business / Schedule C</option>
            <option value="rental">Rental activity</option>
            <option value="royalty">Royalty income</option>
            <option value="interest">Interest income</option>
            <option value="prize">Prize, award, or other income</option>
          </select>
        </div>
        <p className="self-end text-xs text-muted-foreground">We block a tax-liability result until this choice is explicit; 1099-MISC reporting does not by itself establish self-employment tax.</p>
      </div>
    );
  }

  if (incomeType === 'stock_gains' || incomeType === 'stock_losses' || incomeType === 'crypto') {
    return (
      <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
        <p className="text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">Capital asset details are required.</span>{' '}
          A net amount alone cannot determine short-term versus long-term treatment, Form 8949 reporting, or wash-sale review.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Holding period</label>
            <select
              {...register(`income.sources.${index}.metadata.holdingPeriod` as const)}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">Choose</option>
              <option value="short_term">One year or less</option>
              <option value="long_term">More than one year</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Sale proceeds (USD)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={dollarsFromCents(metadata?.proceedsCents)}
              onChange={(event) => {
                const amount = Number(event.target.value);
                setMetadataValue(
                  'proceedsCents',
                  Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) : 0,
                );
              }}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Cost basis (USD)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={dollarsFromCents(metadata?.costBasisCents)}
              onChange={(event) => {
                const amount = Number(event.target.value);
                setMetadataValue(
                  'costBasisCents',
                  Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) : 0,
                );
              }}
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
        </div>
      </div>
    );
  }

  if (incomeType === 'rental') {
    return (
      <div className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-3 text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">Rental activity detected.</span>{' '}
        Continue to the Rental Properties step to add basis, land value, placed-in-service date, personal-use days, and expenses. Taxlyo will not estimate depreciation from rent alone.
      </div>
    );
  }

  return null;
}
