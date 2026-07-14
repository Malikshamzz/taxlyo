'use client';

import { Users } from 'lucide-react';

export function HouseholdStep() {
  return (
    <div className="mx-auto flex max-w-xl flex-col py-6 sm:py-10">
      <div className="mb-8">
        <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          <Users className="size-6 text-primary" /> Household privacy
        </h2>
        <p className="mt-2 text-muted-foreground">
          Taxlyo does not collect household names, dates of birth, or taxpayer identification numbers during planning onboarding.
        </p>
      </div>
      <div className="rounded-2xl border border-border bg-card p-5 text-sm leading-6 text-muted-foreground">
        Your tax household selection is already saved. Add scenario-specific household assumptions later when you need to compare an estimate.
      </div>
    </div>
  );
}
