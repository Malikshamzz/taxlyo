'use client';

import React from 'react';
import { useForm, FormProvider } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, ChevronRight, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { onboardingSchema, type OnboardingFormData } from '../schemas';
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

  const methods = useForm<OnboardingFormData>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      state: initialData.state || '',
      businessType: initialData.businessType || undefined,
      estimatedIncome: initialData.estimatedIncome || '',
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
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      {/* Progress Header */}
      <header className="sticky top-0 z-10 bg-white/80 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-sm">
              TL
            </div>
            <span className="font-semibold text-slate-900 tracking-tight hidden sm:inline-block">TaxLayer</span>
          </div>

          <div className="flex-1 max-w-xs mx-4">
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <motion.div 
                className="h-full bg-blue-600 rounded-full"
                initial={{ width: 0 }}
                animate={{ width: `${progress}%` }}
                transition={{ duration: 0.3, ease: 'easeInOut' }}
              />
            </div>
          </div>

          <div className="text-sm font-medium text-slate-500 w-20 text-right">
            {isSavingDraft ? (
              <span className="flex items-center justify-end gap-1 text-slate-400">
                <Loader2 className="w-3 h-3 animate-spin" /> Saving
              </span>
            ) : (
              <span className="flex items-center justify-end gap-1 text-emerald-600">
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
              <div className="mb-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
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
              <div className="mt-12 flex items-center justify-between pt-6 border-t border-slate-200">
                <button
                  type="button"
                  onClick={goToPreviousStep}
                  className="px-6 py-3 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={isSavingDraft || isPending}
                  className="px-8 py-3 bg-slate-900 text-white rounded-full font-medium text-sm hover:bg-slate-800 transition-colors flex items-center gap-2 shadow-sm"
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
