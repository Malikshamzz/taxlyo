'use client';

import { useFormContext } from 'react-hook-form';
import { Calendar, Shield, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { OnboardingFormRawData } from '../../schemas';

interface WelcomeStepProps {
  onNext: () => void;
}

export function WelcomeStep({ onNext }: WelcomeStepProps) {
  const { watch, setValue } = useFormContext<OnboardingFormRawData>();
  const selectedYear = watch('taxYear') || 2026;

  const handleYearSelect = (year: number) => {
    setValue('taxYear', year, { shouldValidate: true });
  };

  return (
    <div className="flex flex-col py-6 sm:py-10 max-w-xl mx-auto">
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center p-3 bg-primary/10 text-primary rounded-2xl mb-4">
          <Sparkles className="h-6 w-6 animate-pulse" />
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          Welcome to TaxLayer
        </h1>
        <p className="mt-3 text-lg text-muted-foreground">
          Let&apos;s build your Tax Intelligence Profile. This single source of truth will drive all calculations, deductions, and optimization scenarios.
        </p>
      </div>

      <div className="space-y-6">
        <div>
          <label className="block text-sm font-semibold text-foreground mb-3 text-center sm:text-left">
            Which tax year are you filing for?
          </label>
          <div className="grid grid-cols-3 gap-4">
            {[2024, 2025, 2026].map((year) => {
              const active = selectedYear === year;
              return (
                <button
                  key={year}
                  type="button"
                  onClick={() => handleYearSelect(year)}
                  className={`flex flex-col items-center justify-center p-5 rounded-2xl border-2 transition-all ${
                    active
                      ? 'border-primary bg-primary/5 text-primary shadow-sm scale-102 font-semibold'
                      : 'border-border bg-card text-card-foreground hover:border-muted-foreground/30'
                  }`}
                >
                  <Calendar className={`h-5 w-5 mb-2 ${active ? 'text-primary' : 'text-muted-foreground'}`} />
                  <span className="text-lg">{year}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 bg-muted/50 rounded-2xl border border-border flex items-start gap-3">
          <Shield className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
          <div className="text-sm text-muted-foreground">
            <span className="font-semibold text-foreground">Secure & Encrypted:</span> Your data is protected using bank-grade security protocols. You can pause and resume onboarding at any point.
          </div>
        </div>

        <div className="pt-4 flex justify-center">
          <Button
            type="button"
            onClick={onNext}
            className="w-full sm:w-auto px-10 py-6 rounded-full text-base font-semibold shadow-md"
          >
            Get Started
          </Button>
        </div>
      </div>
    </div>
  );
}
