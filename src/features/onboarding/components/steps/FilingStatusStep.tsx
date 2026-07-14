'use client';

import { Calculator } from 'lucide-react';
import { useFormContext } from 'react-hook-form';
import type { OnboardingFormRawData } from '../../schemas';

const statuses = [
  { value: 'single', label: 'Single', description: 'For an individual taxpayer.' },
  { value: 'married_jointly', label: 'Married jointly', description: 'For a combined household estimate.' },
  { value: 'married_separately', label: 'Married separately', description: 'For an individual estimate while married.' },
  { value: 'head_of_household', label: 'Head of household', description: 'For a qualifying household estimate.' },
  { value: 'qualifying_surviving_spouse', label: 'Qualifying surviving spouse', description: 'For a qualifying household estimate.' },
] as const;

export function FilingStatusStep() {
  const { setValue, watch, formState: { errors } } = useFormContext<OnboardingFormRawData>();
  const selectedStatus = watch('filing.filingStatus') || 'single';

  return (
    <div className="mx-auto flex max-w-xl flex-col py-6 sm:py-10">
      <div className="mb-8">
        <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          <Calculator className="size-6 text-primary" /> Tax household
        </h2>
        <p className="mt-2 text-muted-foreground">
          This is the one household input used to select the right planning thresholds and tax brackets.
        </p>
      </div>

      <div className="space-y-3">
        {statuses.map((status) => {
          const active = selectedStatus === status.value;
          return (
            <button
              key={status.value}
              type="button"
              onClick={() => setValue('filing.filingStatus', status.value, { shouldDirty: true, shouldValidate: true })}
              className={`flex w-full items-start gap-3 rounded-2xl border-2 p-4 text-left transition ${active ? 'border-primary bg-primary/5 shadow-sm' : 'border-border bg-card hover:border-muted-foreground/30'}`}
            >
              <span className={`mt-1 size-4 rounded-full border-2 ${active ? 'border-primary bg-primary ring-2 ring-primary/20' : 'border-muted-foreground/50'}`} />
              <span>
                <span className="block font-semibold text-foreground">{status.label}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{status.description}</span>
              </span>
            </button>
          );
        })}
        {errors.filing?.filingStatus && <p className="text-xs text-destructive">{errors.filing.filingStatus.message}</p>}
      </div>
    </div>
  );
}
