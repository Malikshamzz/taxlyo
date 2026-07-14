'use client';

import { ShieldCheck } from 'lucide-react';

export function SpecialSituationsStep() {
  return (
    <div className="mx-auto flex max-w-xl flex-col py-6 sm:py-10">
      <div className="mb-8">
        <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          <ShieldCheck className="size-6 text-primary" /> Keep planning focused
        </h2>
        <p className="mt-2 text-muted-foreground">
          Taxlyo collects only the information needed for simulations, deductions, state comparisons, and financial insights.
        </p>
      </div>
      <div className="rounded-2xl border border-border bg-card p-5 text-sm leading-6 text-muted-foreground">
        Filing compliance, identity details, and submission information are intentionally outside this onboarding flow.
      </div>
    </div>
  );
}
