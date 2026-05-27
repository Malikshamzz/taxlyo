'use client';

import React from 'react';
import { useForm, FormProvider } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, ChevronRight, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { BrandLogo } from '@/components/brand/brand-logo';
import { onboardingSchema, type OnboardingFormData, type OnboardingFormRawData } from '../schemas';
import { STEP_ORDER, type OnboardingStep } from '../types';
import { finalizeOnboardingAction } from '../actions/finalize';

import { WelcomeStep } from './steps/WelcomeStep';
import { StateStep } from './steps/StateStep';
import { BusinessStep } from './steps/BusinessStep';
import { IncomeStep } from './steps/IncomeStep';
import { GoalsStep } from './steps/GoalsStep';
import { CompletionStep } from './steps/CompletionStep';

import { usePersistedForm } from '../hooks/use-persisted-form';

interface Props {
  initialStep?: OnboardingStep;
  initialVersion?: number;
  initialData?: Partial<OnboardingFormData>;
}

export function OnboardingFlow({ initialStep = 'welcome', initialVersion = 1, initialData = {} }: Props) {
  const router = useRouter();

  const methods = useForm<OnboardingFormRawData, unknown, OnboardingFormData>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      state: initialData.state || '',
      city: initialData.city || '',
      filingStatus: initialData.filingStatus || 'single',
      businessType: initialData.businessType || undefined,
      estimatedIncome: initialData.estimatedIncome || '',
      retirementPlanType: initialData.retirementPlanType || 'none',
      annualRetirementContribution: initialData.annualRetirementContribution || 0,
      healthcareDeductionEstimate: initialData.healthcareDeductionEstimate || 0,
      quarterlyPaymentPreference: initialData.quarterlyPaymentPreference || 'safe_harbor',
      taxOptimizationGoals: initialData.taxOptimizationGoals || [],
      aiPersonalizationEnabled: initialData.aiPersonalizationEnabled ?? true,
    },
    mode: 'onChange',
  });

  const { handleSubmit, getValues, watch } = methods;

  const {
    currentStep,
    setCurrentStep,
    saveError,
    setSaveError,
    isSavingDraft,
    isPending,
    startTransition,
    saveStep,
  } = usePersistedForm({ initialStep, initialVersion, watch });

  const goToNextStep = async () => {
    const currentIndex = STEP_ORDER.indexOf(currentStep);
    if (currentIndex < STEP_ORDER.length - 1) {
      const nextStep = STEP_ORDER[currentIndex + 1];
      const previousStep = currentStep;
      
      // Optimistic transition
      setSaveError(null);
      setCurrentStep(nextStep);
      
      // Save progress
      startTransition(async () => {
        try {
          await saveStep(nextStep, getValues());
        } catch {
          setCurrentStep(previousStep);
        }
      });
    }
  };

  const goToPreviousStep = () => {
    const currentIndex = STEP_ORDER.indexOf(currentStep);
    if (currentIndex > 0) {
      setCurrentStep(STEP_ORDER[currentIndex - 1]);
    }
  };

  const onSubmit = async (data: OnboardingFormData) => {
    if (currentStep !== 'complete') {
      goToNextStep();
      return;
    }

    startTransition(async () => {
      try {
        setSaveError(null);
        const result = await finalizeOnboardingAction(data);
        router.replace(result.redirectUrl);
        router.refresh();
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : 'Failed to complete onboarding');
      }
    });
  };

  const renderStep = () => {
    switch (currentStep) {
      case 'welcome': return <WelcomeStep onNext={goToNextStep} />;
      case 'state': return <StateStep />;
      case 'business': return <BusinessStep />;
      case 'income': return <IncomeStep />;
      case 'goals': return <GoalsStep />;
      case 'complete': return <CompletionStep isSubmitting={isPending} />;
      default: return null;
    }
  };

  const stepIndex = STEP_ORDER.indexOf(currentStep);
  const progress = ((stepIndex + 1) / STEP_ORDER.length) * 100;

  return (
    <div className="min-h-screen bg-muted flex flex-col font-sans">
      {/* Progress Header */}
      <header className="sticky top-0 z-10 bg-background/85 backdrop-blur-md border-b border-border">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between">
          <BrandLogo
            priority
            imageClassName="size-8"
            textClassName="hidden text-base sm:inline-block"
          />

          <div className="flex-1 max-w-xs mx-4">
            <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
              <motion.div 
                className="h-full bg-primary rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${progress}%` }}
                transition={{ duration: 0.3, ease: 'easeInOut' }}
              />
            </div>
          </div>

          <div className="text-sm font-medium text-muted-foreground w-20 text-right">
            {isSavingDraft ? (
              <span className="flex items-center justify-end gap-1 text-muted-foreground">
                <Loader2 className="w-3 h-3 animate-spin" /> Saving
              </span>
            ) : (
              <span className="flex items-center justify-end gap-1 text-success">
                <CheckCircle2 className="w-3 h-3" /> Saved
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8 w-full max-w-2xl mx-auto">
        <FormProvider {...methods}>
          <form onSubmit={handleSubmit(onSubmit)} className="w-full flex flex-col min-h-[60vh]">
            {saveError && (
              <div className="mb-6 rounded-lg border border-destructive/25 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {saveError}
              </div>
            )}

            <AnimatePresence mode="wait">
              <motion.div
                key={currentStep}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.3 }}
                className="flex-1 flex flex-col"
              >
                {renderStep()}
              </motion.div>
            </AnimatePresence>

            {/* Navigation Footer */}
            {currentStep !== 'welcome' && currentStep !== 'complete' && (
              <div className="mt-12 flex items-center justify-between pt-6 border-t border-border">
                <button
                  type="button"
                  onClick={goToPreviousStep}
                  className="px-6 py-3 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={isSavingDraft || isPending}
                  className="px-8 py-3 bg-primary text-primary-foreground rounded-full font-medium text-sm hover:bg-primary/90 transition-colors flex items-center gap-2 shadow-sm"
                >
                  {isPending ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Saving
                    </>
                  ) : (
                    <>
                      Continue <ChevronRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            )}
          </form>
        </FormProvider>
      </main>
    </div>
  );
}
