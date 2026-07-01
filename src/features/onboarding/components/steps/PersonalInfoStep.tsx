'use client';

import { useFormContext } from 'react-hook-form';
import { User, ShieldAlert } from 'lucide-react';
import type { OnboardingFormRawData } from '../../schemas';

export function PersonalInfoStep() {
  const {
    register,
    watch,
    formState: { errors },
  } = useFormContext<OnboardingFormRawData>();

  const hasItin = watch('personal.hasItin') ?? false;

  return (
    <div className="flex flex-col py-6 sm:py-10 max-w-xl mx-auto">
      <div className="mb-8">
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <User className="h-6 w-6 text-primary" /> Personal Information
        </h2>
        <p className="text-muted-foreground mt-2">
          Provide your basic personal details. IRS rules require accurate demographic info.
        </p>
      </div>

      <div className="space-y-5">
        {/* Name Fields */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">First Name</label>
            <input
              type="text"
              {...register('personal.firstName')}
              className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
              placeholder="John"
            />
            {errors.personal?.firstName && (
              <p className="text-xs text-destructive">{errors.personal.firstName.message}</p>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">Last Name</label>
            <input
              type="text"
              {...register('personal.lastName')}
              className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
              placeholder="Doe"
            />
            {errors.personal?.lastName && (
              <p className="text-xs text-destructive">{errors.personal.lastName.message}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">Middle Name (Optional)</label>
            <input
              type="text"
              {...register('personal.middleName')}
              className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
              placeholder="Robert"
            />
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">Suffix (Optional)</label>
            <select
              {...register('personal.suffix')}
              className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
            >
              <option value="">None</option>
              <option value="Jr">Jr</option>
              <option value="Sr">Sr</option>
              <option value="II">II</option>
              <option value="III">III</option>
              <option value="IV">IV</option>
            </select>
          </div>
        </div>

        {/* DOB & SSN */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">Date of Birth</label>
            <input
              type="date"
              {...register('personal.dateOfBirth')}
              className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
            />
            {errors.personal?.dateOfBirth && (
              <p className="text-xs text-destructive">{errors.personal.dateOfBirth.message}</p>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">
              {hasItin ? 'ITIN (Last 4)' : 'SSN (Last 4)'}
            </label>
            <input
              type="text"
              maxLength={4}
              {...register(hasItin ? 'personal.itinLast4' : 'personal.ssnLast4')}
              className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition text-center tracking-widest"
              placeholder="1234"
            />
            {hasItin
              ? errors.personal?.itinLast4 && (
                  <p className="text-xs text-destructive">{errors.personal.itinLast4.message}</p>
                )
              : errors.personal?.ssnLast4 && (
                  <p className="text-xs text-destructive">{errors.personal.ssnLast4.message}</p>
                )}
          </div>
        </div>

        {/* Phone & Email */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">Phone Number</label>
            <input
              type="tel"
              {...register('personal.phone')}
              className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
              placeholder="(555) 000-0000"
            />
          </div>

          <div className="space-y-1">
            <label className="text-sm font-medium text-foreground">Email Address</label>
            <input
              type="email"
              {...register('personal.email')}
              className="w-full rounded-xl border border-input bg-background px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
              placeholder="john@example.com"
            />
            {errors.personal?.email && (
              <p className="text-xs text-destructive">{errors.personal.email.message}</p>
            )}
          </div>
        </div>

        {/* Citizenship Checkbox */}
        <div className="border border-border p-4 rounded-2xl space-y-3 bg-muted/20">
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="hasItin"
              {...register('personal.hasItin')}
              className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
            />
            <label htmlFor="hasItin" className="text-sm font-medium text-foreground">
              I file taxes using an ITIN rather than an SSN
            </label>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="isUsCitizen"
              {...register('personal.isUsCitizen')}
              className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
            />
            <label htmlFor="isUsCitizen" className="text-sm font-medium text-foreground">
              I am a US Citizen
            </label>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="isResidentAlien"
              {...register('personal.isResidentAlien')}
              className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
            />
            <label htmlFor="isResidentAlien" className="text-sm font-medium text-foreground">
              I am a Resident Alien (if not a US citizen)
            </label>
          </div>
        </div>

        {/* Health Flags */}
        <div className="border border-border p-4 rounded-2xl space-y-3 bg-muted/20">
          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="isBlind"
              {...register('personal.isBlind')}
              className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
            />
            <label htmlFor="isBlind" className="text-sm font-medium text-foreground">
              Legally Blind (allows larger standard deduction)
            </label>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="checkbox"
              id="isDisabled"
              {...register('personal.isDisabled')}
              className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
            />
            <label htmlFor="isDisabled" className="text-sm font-medium text-foreground">
              Permanently and Totally Disabled
            </label>
          </div>
        </div>

        <div className="p-3 bg-primary/5 rounded-xl flex items-start gap-2 border border-primary/10">
          <ShieldAlert className="h-4 w-4 text-primary shrink-0 mt-0.5" />
          <p className="text-xs text-muted-foreground">
            This information is used strictly to identify deductions and filing requirements. We do not sell or share your demographic or identification details.
          </p>
        </div>
      </div>
    </div>
  );
}
