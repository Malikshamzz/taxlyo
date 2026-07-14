'use client';

import { User } from 'lucide-react';
import { useFormContext } from 'react-hook-form';
import type { OnboardingFormRawData } from '../../schemas';

const inputClass = 'w-full rounded-xl border border-input bg-background px-4 py-3 text-base transition focus:border-transparent focus:outline-none focus:ring-2 focus:ring-primary';

export function PersonalInfoStep() {
  const { register, formState: { errors } } = useFormContext<OnboardingFormRawData>();

  return (
    <div className="mx-auto flex max-w-xl flex-col py-6 sm:py-10">
      <div className="mb-8">
        <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          <User className="size-6 text-primary" /> Personal profile
        </h2>
        <p className="mt-2 text-muted-foreground">
          Add the details Taxlyo uses to personalize your workspace and reports.
        </p>
      </div>

      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-sm font-medium text-foreground">First name</span>
            <input {...register('personal.firstName')} autoComplete="given-name" className={inputClass} placeholder="Jordan" />
            {errors.personal?.firstName && <p className="text-xs text-destructive">{errors.personal.firstName.message}</p>}
          </label>
          <label className="space-y-1">
            <span className="text-sm font-medium text-foreground">Last name</span>
            <input {...register('personal.lastName')} autoComplete="family-name" className={inputClass} placeholder="Lee" />
            {errors.personal?.lastName && <p className="text-xs text-destructive">{errors.personal.lastName.message}</p>}
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-sm font-medium text-foreground">Email</span>
            <input type="email" {...register('personal.email')} autoComplete="email" className={inputClass} placeholder="jordan@example.com" />
            {errors.personal?.email && <p className="text-xs text-destructive">{errors.personal.email.message}</p>}
          </label>
          <label className="space-y-1">
            <span className="text-sm font-medium text-foreground">Phone (optional)</span>
            <input type="tel" {...register('personal.phone')} autoComplete="tel" className={inputClass} placeholder="(555) 000-0000" />
          </label>
        </div>
      </div>
    </div>
  );
}
