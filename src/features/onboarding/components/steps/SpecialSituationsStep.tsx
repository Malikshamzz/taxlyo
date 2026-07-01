'use client';

import { useFormContext } from 'react-hook-form';
import { AlertCircle, Globe, Shield, UserCheck, Receipt } from 'lucide-react';
import type { OnboardingFormRawData } from '../../schemas';

export function SpecialSituationsStep() {
  const {
    register,
    watch,
    setValue,
  } = useFormContext<OnboardingFormRawData>();

  const hasForeignAccounts = watch('special_situations.situation.hasForeignAccounts') ?? false;
  const isMilitary = watch('special_situations.situation.isMilitary') ?? false;
  const hasAlimony = watch('special_situations.situation.hasAlimony') ?? false;
  const hasNetOperatingLoss = watch('special_situations.situation.hasNetOperatingLoss') ?? false;

  return (
    <div className="flex flex-col py-6 sm:py-10 max-w-xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl flex items-center gap-2">
          <AlertCircle className="h-6 w-6 text-primary" /> Special Situations
        </h2>
        <p className="text-muted-foreground mt-2">
          Almost done! Select any specialized situations that apply to you. These can trigger additional IRS form requirements or unique deductions.
        </p>
      </div>

      <div className="space-y-6">
        {/* 1. Foreign Accounts & Compliance */}
        <div className="border border-border p-5 rounded-2xl bg-card space-y-4 shadow-sm">
          <h3 className="font-semibold text-base text-foreground flex items-center gap-2 border-b border-border pb-2">
            <Globe className="h-5 w-5 text-primary" /> Foreign Accounts & Assets
          </h3>

          <div className="space-y-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                {...register('special_situations.situation.hasForeignAccounts')}
                className="h-4 w-4 rounded border-gray-300 text-primary"
              />
              <span className="text-sm text-foreground font-medium">
                I hold accounts or financial assets in a foreign country
              </span>
            </label>

            {hasForeignAccounts && (
              <div className="pl-6 space-y-3 pt-1 border-l-2 border-primary/20">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-muted-foreground">Maximum value of all foreign accounts in USD</label>
                  <input
                    type="number"
                    placeholder="e.g. 15000"
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setValue('special_situations.situation.foreignAccountMaxValueCents', isNaN(val) ? null : Math.round(val * 100));
                    }}
                    defaultValue={watch('special_situations.situation.foreignAccountMaxValueCents') ? watch('special_situations.situation.foreignAccountMaxValueCents')! / 100 : ''}
                  />
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      {...register('special_situations.situation.hasFbarRequirement')}
                      className="h-4 w-4 rounded border-gray-300 text-primary"
                    />
                    <span className="text-xs text-muted-foreground">
                      I have an FBAR filing requirement (combined foreign account values &gt; $10,000 at any time)
                    </span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      {...register('special_situations.situation.hasFatcaRequirement')}
                      className="h-4 w-4 rounded border-gray-300 text-primary"
                    />
                    <span className="text-xs text-muted-foreground">
                      I have a FATCA requirement (Form 8938)
                    </span>
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 2. Special Occupations */}
        <div className="border border-border p-5 rounded-2xl bg-card space-y-4 shadow-sm">
          <h3 className="font-semibold text-base text-foreground flex items-center gap-2 border-b border-border pb-2">
            <UserCheck className="h-5 w-5 text-primary" /> Special Classifications
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex items-center gap-2 cursor-pointer bg-muted/20 p-2.5 rounded-xl border border-border/80">
              <input
                type="checkbox"
                {...register('special_situations.situation.isMilitary')}
                className="h-4 w-4 rounded border-gray-300 text-primary"
              />
              <span className="text-xs font-semibold text-foreground">Active/Retired Military</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer bg-muted/20 p-2.5 rounded-xl border border-border/80">
              <input
                type="checkbox"
                {...register('special_situations.situation.isClergy')}
                className="h-4 w-4 rounded border-gray-300 text-primary"
              />
              <span className="text-xs font-semibold text-foreground">Clergy Member / Minister</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer bg-muted/20 p-2.5 rounded-xl border border-border/80">
              <input
                type="checkbox"
                {...register('special_situations.situation.isEducator')}
                className="h-4 w-4 rounded border-gray-300 text-primary"
              />
              <span className="text-xs font-semibold text-foreground">K-12 School Educator</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer bg-muted/20 p-2.5 rounded-xl border border-border/80">
              <input
                type="checkbox"
                {...register('special_situations.situation.isFirstResponder')}
                className="h-4 w-4 rounded border-gray-300 text-primary"
              />
              <span className="text-xs font-semibold text-foreground">First Responder</span>
            </label>
          </div>

          {isMilitary && (
            <div className="pl-4 space-y-2 border-l-2 border-primary/20 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  {...register('special_situations.situation.isActiveDuty')}
                  className="h-4 w-4 rounded border-gray-300 text-primary"
                />
                <span className="text-xs text-muted-foreground">Active Duty (eligible for combat zone tax exclusion)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  {...register('special_situations.situation.militaryCombatZone')}
                  className="h-4 w-4 rounded border-gray-300 text-primary"
                />
                <span className="text-xs text-muted-foreground">Served in designated combat zone during tax year</span>
              </label>
            </div>
          )}
        </div>

        {/* 3. Miscellaneous Situations */}
        <div className="border border-border p-5 rounded-2xl bg-card space-y-4 shadow-sm">
          <h3 className="font-semibold text-base text-foreground flex items-center gap-2 border-b border-border pb-2">
            <Receipt className="h-5 w-5 text-primary" /> Other Financial Events
          </h3>

          <div className="space-y-4">
            {/* Student Loans */}
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                {...register('special_situations.situation.hadStudentLoans')}
                className="h-4 w-4 rounded border-gray-300 text-primary"
              />
              <span className="text-sm font-medium text-foreground">
                I paid off or hold active student loans
              </span>
            </label>

            {/* Adopted Child */}
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                {...register('special_situations.situation.adoptedChild')}
                className="h-4 w-4 rounded border-gray-300 text-primary"
              />
              <span className="text-sm font-medium text-foreground">
                I adopted a child during the tax year (adoption tax credit)
              </span>
            </label>

            {/* Exercised ISOs */}
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                {...register('special_situations.situation.exercisedIso')}
                className="h-4 w-4 rounded border-gray-300 text-primary"
              />
              <span className="text-sm font-medium text-foreground">
                I exercised Incentive Stock Options (ISOs) (potential AMT adjustment)
              </span>
            </label>

            {/* Net Operating Loss */}
            <div className="space-y-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  {...register('special_situations.situation.hasNetOperatingLoss')}
                  className="h-4 w-4 rounded border-gray-300 text-primary"
                />
                <span className="text-sm font-medium text-foreground">
                  I have a Net Operating Loss (NOL) carryforward
                </span>
              </label>

              {hasNetOperatingLoss && (
                <div className="pl-6 pt-1">
                  <label className="text-xs font-semibold text-muted-foreground">Carryforward Amount (USD)</label>
                  <input
                    type="number"
                    placeholder="Carryforward Amount"
                    className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setValue('special_situations.situation.nolCarryforwardCents', isNaN(val) ? null : Math.round(val * 100));
                    }}
                    defaultValue={watch('special_situations.situation.nolCarryforwardCents') ? watch('special_situations.situation.nolCarryforwardCents')! / 100 : ''}
                  />
                </div>
              )}
            </div>

            {/* Alimony */}
            <div className="space-y-3 bg-muted/10 p-3 rounded-xl border border-border/80">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  {...register('special_situations.situation.hasAlimony')}
                  className="h-4 w-4 rounded border-gray-300 text-primary"
                />
                <span className="text-sm font-semibold text-foreground">
                  I paid or received alimony during the year
                </span>
              </label>

              {hasAlimony && (
                <div className="pl-6 space-y-3 pt-1 border-l-2 border-primary/20">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Alimony Paid (USD)</label>
                      <input
                        type="number"
                        placeholder="0"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setValue('special_situations.situation.alimonyPaidCents', isNaN(val) ? 0 : Math.round(val * 100));
                        }}
                        defaultValue={watch('special_situations.situation.alimonyPaidCents') ? (watch('special_situations.situation.alimonyPaidCents') ?? 0) / 100 : ''}
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-muted-foreground">Alimony Received (USD)</label>
                      <input
                        type="number"
                        placeholder="0"
                        className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setValue('special_situations.situation.alimonyReceivedCents', isNaN(val) ? 0 : Math.round(val * 100));
                        }}
                        defaultValue={watch('special_situations.situation.alimonyReceivedCents') ? (watch('special_situations.situation.alimonyReceivedCents') ?? 0) / 100 : ''}
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      {...register('special_situations.situation.divorceDateBefore2019')}
                      className="h-4 w-4 rounded border-gray-300 text-primary"
                    />
                    <span className="text-xs text-muted-foreground">
                      Our divorce agreement was finalized before Jan 1, 2019 (affects tax deductibility)
                    </span>
                  </label>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="p-4 bg-muted/50 rounded-2xl border border-border flex items-start gap-2">
        <Shield className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
        <p className="text-xs text-muted-foreground">
          By disclosing these special situations, our optimization pipeline will intelligently flag when you qualify for exemptions, foreign tax credits, or must submit specialized compliance forms like FinCEN Form 114 (FBAR).
        </p>
      </div>
    </div>
  );
}
