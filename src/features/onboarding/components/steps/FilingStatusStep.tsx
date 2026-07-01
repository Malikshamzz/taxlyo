'use client';

import { useFormContext } from 'react-hook-form';
import { HelpCircle, CheckSquare, CreditCard } from 'lucide-react';
import type { OnboardingFormRawData } from '../../schemas';

export function FilingStatusStep() {
  const {
    register,
    watch,
    setValue,
    formState: { errors },
  } = useFormContext<OnboardingFormRawData>();

  const selectedStatus = watch('filing.filingStatus') || 'single';
  const showPriorYearDetails = watch('filing.efileConsent') ?? true;

  const statuses = [
    { value: 'single', label: 'Single', desc: 'Unmarried or legally separated on the last day of the tax year.' },
    { value: 'married_jointly', label: 'Married Filing Jointly', desc: 'Married taxpayers filing a single return together.' },
    { value: 'married_separately', label: 'Married Filing Separately', desc: 'Married taxpayers choosing to file separate returns.' },
    { value: 'head_of_household', label: 'Head of Household', desc: 'Unmarried taxpayers who pay >50% of keeping up a home for a qualifying dependent.' },
    { value: 'qualifying_surviving_spouse', label: 'Qualifying Surviving Spouse', desc: 'Widows/widowers with a dependent child (retains married jointly rates).' },
  ];

  const handleStatusSelect = (status: string) => {
    setValue('filing.filingStatus', status as 'single' | 'married_jointly' | 'married_separately' | 'head_of_household' | 'qualifying_surviving_spouse', { shouldValidate: true });
  };

  return (
    <div className="flex flex-col py-6 sm:py-10 max-w-xl mx-auto">
      <div className="mb-8">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <HelpCircle className="h-6 w-6 text-primary" /> Filing Status
        </h2>
        <p className="text-muted-foreground mt-2">
          Select your filing status. This determines your tax brackets and standard deduction amounts.
        </p>
      </div>

      <div className="space-y-6">
        {/* Filing Status Selection cards */}
        <div className="space-y-3">
          <label className="text-sm font-semibold text-foreground">What is your filing status?</label>
          <div className="space-y-3">
            {statuses.map((item) => {
              const active = selectedStatus === item.value;
              return (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => handleStatusSelect(item.value)}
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
                    <span className="font-semibold block text-base text-foreground">{item.label}</span>
                    <span className="text-sm text-muted-foreground mt-0.5 block">{item.desc}</span>
                  </div>
                </button>
              );
            })}
          </div>
          {errors.filing?.filingStatus && (
            <p className="text-xs text-destructive">{errors.filing.filingStatus.message}</p>
          )}
        </div>

        {/* E-File Consent & Prior Year Security */}
        <div className="border border-border p-5 rounded-2xl bg-muted/20 space-y-4">
          <h3 className="font-semibold text-base text-foreground flex items-center gap-2">
            <CheckSquare className="h-5 w-5 text-primary" /> E-File Consent & IRS Security
          </h3>
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="efileConsent"
              {...register('filing.efileConsent')}
              className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
            />
            <label htmlFor="efileConsent" className="text-sm font-medium text-foreground">
              I consent to e-filing my tax return at the end of the year
            </label>
          </div>

          {showPriorYearDetails && (
            <div className="grid grid-cols-2 gap-4 pt-2">
              <div className="space-y-1">
                <label className="text-sm font-medium text-foreground">Prior Year AGI (Dollars)</label>
                <input
                  type="number"
                  placeholder="e.g. 52000"
                  className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
                  onChange={(e) => {
                    const dollars = parseFloat(e.target.value) || 0;
                    setValue('filing.priorYearAgiCents', Math.round(dollars * 100), { shouldValidate: true });
                  }}
                  defaultValue={watch('filing.priorYearAgiCents') ? (watch('filing.priorYearAgiCents')! / 100) : ''}
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium text-foreground">Prior Year PIN (5 digits)</label>
                <input
                  type="text"
                  maxLength={5}
                  {...register('filing.priorYearPin')}
                  placeholder="12345"
                  className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition text-center tracking-widest"
                />
                {errors.filing?.priorYearPin && (
                  <p className="text-xs text-destructive">{errors.filing.priorYearPin.message}</p>
                )}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">IRS Identity Protection PIN (6 digits - if applicable)</label>
            <input
              type="text"
              maxLength={6}
              {...register('filing.identityProtectionPin')}
              placeholder="123456"
              className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition tracking-widest"
            />
            {errors.filing?.identityProtectionPin && (
              <p className="text-xs text-destructive">{errors.filing.identityProtectionPin.message}</p>
            )}
          </div>
        </div>

        {/* Direct Deposit details */}
        <div className="border border-border p-5 rounded-2xl bg-muted/20 space-y-4">
          <h3 className="font-semibold text-base text-foreground flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-primary" /> Direct Deposit (Refund/Payment)
          </h3>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm font-medium text-foreground">Routing Number (9 digits)</label>
              <input
                type="text"
                maxLength={9}
                {...register('filing.directDepositRouting')}
                placeholder="123456789"
                className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition tracking-widest"
              />
              {errors.filing?.directDepositRouting && (
                <p className="text-xs text-destructive">{errors.filing.directDepositRouting.message}</p>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-sm font-medium text-foreground">Account Number</label>
              <input
                type="text"
                {...register('filing.directDepositAccount')}
                placeholder="000123456789"
                className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
              />
              {errors.filing?.directDepositAccount && (
                <p className="text-xs text-destructive">{errors.filing.directDepositAccount.message}</p>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">Account Type</label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  value="checking"
                  {...register('filing.directDepositType')}
                  className="h-4 w-4 text-primary focus:ring-primary"
                />
                <span className="text-sm text-foreground">Checking Account</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  value="savings"
                  {...register('filing.directDepositType')}
                  className="h-4 w-4 text-primary focus:ring-primary"
                />
                <span className="text-sm text-foreground">Savings Account</span>
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
