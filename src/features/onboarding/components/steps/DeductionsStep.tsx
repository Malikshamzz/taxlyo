'use client';

import { useFormContext } from 'react-hook-form';
import { Percent, Info, Heart, GraduationCap, Coins, Stethoscope } from 'lucide-react';
import type { OnboardingFormRawData } from '../../schemas';

export function DeductionsStep() {
  const {
    register,
    watch,
    setValue,
  } = useFormContext<OnboardingFormRawData>();

  const deductionMethod = watch('deductions.preferences.deductionMethodPreference') || 'undecided';
  const hasHsa = watch('deductions.preferences.hasHsa') ?? false;
  const hasFsa = watch('deductions.preferences.hasFsa') ?? false;
  const deductionMetadata = (watch('deductions.preferences.metadata') ?? {}) as Record<string, unknown>;
  const schedule1AStatus = typeof deductionMetadata.schedule1AStatus === 'string'
    ? deductionMetadata.schedule1AStatus
    : '';

  const setDeductionMetadata = (key: string, value: unknown) => {
    const setUnknownField = setValue as unknown as (
      name: string,
      fieldValue: unknown,
      options: { shouldDirty: boolean; shouldValidate: boolean },
    ) => void;
    setUnknownField(`deductions.preferences.metadata.${key}`, value, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const handleMethodSelect = (method: 'standard' | 'itemized' | 'undecided') => {
    setValue('deductions.preferences.deductionMethodPreference', method, { shouldValidate: true });
  };

  const methods = [
    { value: 'undecided', label: 'Let Taxlyo Decide (Recommended)', desc: 'We will compute both Standard and Itemized and apply whichever saves you more.' },
    { value: 'standard', label: 'Standard Deduction', desc: 'A fixed deduction amount based on your filing status. Safe and simple.' },
    { value: 'itemized', label: 'Itemized Deductions', desc: 'Allows you to list mortgage interest, property taxes, charity, and medical bills.' },
  ];

  // Helper to convert cents to display dollars
  const centsToDisplay = (cents: number | null | undefined): string => {
    if (!cents) return '';
    return String(cents / 100);
  };

  return (
    <div className="flex flex-col py-6 sm:py-10 max-w-xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <Percent className="h-6 w-6 text-primary" /> Tax Deductions
        </h2>
        <p className="text-muted-foreground mt-2">
          Deductions lower your taxable income. Tell us about your preferences and expenses to maximize your write-offs.
        </p>
      </div>

      {/* Deduction Method Selection */}
      <div className="space-y-3">
        <label className="text-sm font-semibold text-foreground">Deduction Method Preference</label>
        <div className="space-y-3">
          {methods.map((m) => {
            const active = deductionMethod === m.value;
            return (
              <button
                key={m.value}
                type="button"
                onClick={() => handleMethodSelect(m.value as 'standard' | 'itemized' | 'undecided')}
                className={`w-full text-left p-4 rounded-2xl border-2 transition-all flex items-start gap-3 ${
                  active
                    ? 'border-primary bg-primary/5 shadow-sm scale-[1.01]'
                    : 'border-border bg-card hover:border-muted-foreground/30'
                }`}
              >
                <div className={`mt-1 h-5 w-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                  active ? 'border-primary bg-primary' : 'border-muted-foreground/50'
                }`}>
                  {active && <div className="h-2.5 w-2.5 rounded-full bg-primary-foreground" />}
                </div>
                <div>
                  <span className="font-semibold block text-base text-foreground">{m.label}</span>
                  <span className="text-sm text-muted-foreground mt-0.5 block">{m.desc}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Itemized Deductions details (visible if itemized or undecided selected) */}
      {deductionMethod !== 'standard' && (
        <div className="border border-border p-5 rounded-2xl bg-card space-y-4 shadow-sm">
          <h3 className="font-semibold text-base text-foreground flex items-center gap-2 border-b border-border pb-2">
            <Heart className="h-5 w-5 text-primary" /> Estimated Itemized Expenses
          </h3>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">Mortgage Interest (Annual USD)</label>
              <input
                type="number"
                placeholder="0"
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setValue('deductions.preferences.mortgageInterestCents', isNaN(val) ? 0 : Math.round(val * 100));
                }}
                defaultValue={centsToDisplay(watch('deductions.preferences.mortgageInterestCents'))}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">Property Taxes (Annual USD)</label>
              <input
                type="number"
                placeholder="0"
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setValue('deductions.preferences.propertyTaxesCents', isNaN(val) ? 0 : Math.round(val * 100));
                }}
                defaultValue={centsToDisplay(watch('deductions.preferences.propertyTaxesCents'))}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">Charitable Contributions (Cash)</label>
              <input
                type="number"
                placeholder="0"
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setValue('deductions.preferences.charitableCashCents', isNaN(val) ? 0 : Math.round(val * 100));
                }}
                defaultValue={centsToDisplay(watch('deductions.preferences.charitableCashCents'))}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">Charitable Contributions (Non-cash)</label>
              <input
                type="number"
                placeholder="0"
                className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setValue('deductions.preferences.charitableNoncashCents', isNaN(val) ? 0 : Math.round(val * 100));
                }}
                defaultValue={centsToDisplay(watch('deductions.preferences.charitableNoncashCents'))}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Out-of-Pocket Medical Expenses (USD)</label>
            <input
              type="number"
              placeholder="0"
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setValue('deductions.preferences.medicalExpensesCents', isNaN(val) ? 0 : Math.round(val * 100));
              }}
              defaultValue={centsToDisplay(watch('deductions.preferences.medicalExpensesCents'))}
            />
            <p className="text-[10px] text-muted-foreground">Note: Medical expenses are only deductible if they exceed 7.5% of your AGI.</p>
          </div>
        </div>
      )}

      {/* Above-the-line / Education Deductions */}
      <div className="border border-border p-5 rounded-2xl bg-card space-y-4 shadow-sm">
        <h3 className="font-semibold text-base text-foreground flex items-center gap-2 border-b border-border pb-2">
          <GraduationCap className="h-5 w-5 text-primary" /> Above-the-Line Deductions
        </h3>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Student Loan Interest Paid (USD)</label>
            <input
              type="number"
              placeholder="0"
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setValue('deductions.preferences.studentLoanInterestCents', isNaN(val) ? 0 : Math.round(val * 100));
              }}
              defaultValue={centsToDisplay(watch('deductions.preferences.studentLoanInterestCents'))}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Educator Expenses (Teachers - USD)</label>
            <input
              type="number"
              placeholder="e.g. 300"
              className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                setValue('deductions.preferences.educatorExpensesCents', isNaN(val) ? 0 : Math.round(val * 100));
              }}
              defaultValue={centsToDisplay(watch('deductions.preferences.educatorExpensesCents'))}
            />
          </div>
        </div>
      </div>

      {/* Schedule 1-A screening */}
      <div className="border border-amber-500/30 bg-amber-500/5 p-5 rounded-2xl space-y-4 shadow-sm">
        <h3 className="font-semibold text-base text-foreground flex items-center gap-2 border-b border-amber-500/20 pb-2">
          <Info className="h-5 w-5 text-amber-700 dark:text-amber-400" /> 2026 Schedule 1-A Screening
        </h3>
        <p className="text-sm text-muted-foreground">
          Review this before Taxlyo shows a liability. Qualified tips, FLSA overtime premiums, qualifying passenger-vehicle loan interest, and the senior deduction can change taxable income even when you use the standard deduction.
        </p>
        <div className="space-y-1">
          <label className="text-xs font-semibold text-muted-foreground">Did any Schedule 1-A deduction potentially apply to you or your spouse?</label>
          <select
            value={schedule1AStatus}
            onChange={(event) => setDeductionMetadata('schedule1AStatus', event.target.value)}
            className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">Choose after reviewing</option>
            <option value="none">No — none of these potentially apply</option>
            <option value="possible">Yes or unsure — I need Schedule 1-A review</option>
          </select>
        </div>
        {schedule1AStatus === 'possible' && (
          <div className="rounded-xl border border-amber-500/25 bg-background/70 p-3 text-xs text-muted-foreground space-y-2">
            <p className="font-medium text-foreground">Taxlyo will hold the liability until these facts are verified.</p>
            <p>Keep the reported tip or overtime amounts, tax-document source, valid-employment-SSN status, vehicle VIN and loan facts if relevant, and each qualifying taxpayer’s age. Income phaseouts and filing-status rules still apply.</p>
          </div>
        )}
      </div>

      {/* HSA & FSA Section */}
      <div className="border border-border p-5 rounded-2xl bg-card space-y-4 shadow-sm">
        <h3 className="font-semibold text-base text-foreground flex items-center gap-2 border-b border-border pb-2">
          <Coins className="h-5 w-5 text-primary" /> Health Savings & Flexible Spending Accounts
        </h3>

        <div className="space-y-4">
          {/* HSA check */}
          <div className="space-y-3 bg-muted/20 p-3 rounded-xl border border-border/80">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                {...register('deductions.preferences.hasHsa')}
                className="h-4 w-4 rounded border-gray-300 text-primary"
              />
              <span className="text-sm font-semibold text-foreground flex items-center gap-1">
                <Stethoscope className="h-4 w-4 text-primary" /> I contributed to a Health Savings Account (HSA)
              </span>
            </label>

            {hasHsa && (
              <div className="space-y-1 pl-6 pt-1">
                <label className="text-xs font-semibold text-muted-foreground">HSA Contributions Reported for the Year (USD)</label>
                <input
                  type="number"
                  placeholder="e.g. 4150"
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setValue('deductions.preferences.hsaContributionCents', isNaN(val) ? 0 : Math.round(val * 100));
                  }}
                  defaultValue={centsToDisplay(watch('deductions.preferences.hsaContributionCents'))}
                />
                <p className="text-[10px] text-muted-foreground">Do not count the same contribution twice here and in Assets &amp; Investments. Coverage type, eligible months, and employer/payroll contributions are reviewed before Taxlyo applies an HSA deduction.</p>
              </div>
            )}
          </div>

          {/* FSA check */}
          <div className="space-y-3 bg-muted/20 p-3 rounded-xl border border-border/80">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                {...register('deductions.preferences.hasFsa')}
                className="h-4 w-4 rounded border-gray-300 text-primary"
              />
              <span className="text-sm font-semibold text-foreground flex items-center gap-1">
                <Coins className="h-4 w-4 text-primary" /> I contributed to a Flexible Spending Account (FSA)
              </span>
            </label>

            {hasFsa && (
              <div className="space-y-1 pl-6 pt-1">
                <label className="text-xs font-semibold text-muted-foreground">Total FSA Contribution Amount (USD)</label>
                <input
                  type="number"
                  placeholder="e.g. 3200"
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setValue('deductions.preferences.fsaContributionCents', isNaN(val) ? 0 : Math.round(val * 100));
                  }}
                  defaultValue={centsToDisplay(watch('deductions.preferences.fsaContributionCents'))}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="p-4 bg-primary/5 rounded-2xl border border-primary/10 flex items-start gap-2">
        <Info className="h-5 w-5 text-primary shrink-0 mt-0.5" />
        <p className="text-xs text-muted-foreground">
          Under the Tax Cuts and Jobs Act, the Standard Deduction is significantly higher for most filers. Listing your expenses here allows us to analyze whether itemization yields any tax delta.
        </p>
      </div>
    </div>
  );
}
