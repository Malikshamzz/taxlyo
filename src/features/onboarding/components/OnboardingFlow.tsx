'use client';

import React from 'react';
import { useForm, FormProvider, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, ChevronRight, Loader2, WifiOff } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { BrandLogo } from '@/components/brand/brand-logo';
import { onboardingSchema, type OnboardingFormData, type OnboardingFormRawData, type OnboardingDraftData } from '../schemas';
import { STEP_ORDER, type OnboardingStep } from '../types';
import { finalizeOnboardingAction } from '../actions/finalize';
import { OnboardingStateMachine } from '../state-machine';
import { useOnlineStatus } from '@/hooks/use-online-status';
import { clearOnboardingCache, getLocalDraftSnapshot } from '@/lib/offline/onboarding-cache';

import { WelcomeStep } from './steps/WelcomeStep';
import { PersonalInfoStep } from './steps/PersonalInfoStep';
import { FilingStatusStep } from './steps/FilingStatusStep';
import { HouseholdStep } from './steps/HouseholdStep';
import { StateResidencyStep } from './steps/StateResidencyStep';
import { IncomeStep } from './steps/IncomeStep';
import { BusinessStep } from './steps/BusinessStep';
import { AssetsInvestmentsStep } from './steps/AssetsInvestmentsStep';
import { RentalsStep } from './steps/RentalsStep';
import { DeductionsStep } from './steps/DeductionsStep';
import { SpecialSituationsStep } from './steps/SpecialSituationsStep';
import { CompletionStep } from './steps/CompletionStep';

import { usePersistedForm } from '../hooks/use-persisted-form';
import { useOfflineSync } from '../hooks/use-offline-sync';

interface Props {
  initialStep?: OnboardingStep;
  initialVersion?: number;
  initialData?: OnboardingDraftData;
}

const STEP_FIELDS: Record<OnboardingStep, Array<keyof OnboardingFormRawData>> = {
  welcome: [],
  personal: ['personal'],
  filing: ['filing'],
  household: ['household'],
  'state-residency': ['state_residency'],
  income: ['income'],
  business: ['business'],
  'assets-investments': ['assets', 'investments'],
  rentals: ['rentals'],
  deductions: ['deductions'],
  'special-situations': ['special_situations'],
  complete: [],
};

function getReachableSteps(formData?: Partial<OnboardingFormRawData>) {
  const steps: OnboardingStep[] = ['welcome'];
  const visited = new Set<OnboardingStep>();
  let currentStep: OnboardingStep = 'welcome';

  while (currentStep !== 'complete' && !visited.has(currentStep)) {
    visited.add(currentStep);
    currentStep = OnboardingStateMachine.getNextStep(currentStep, formData);
    steps.push(currentStep);
  }

  return steps;
}

export function OnboardingFlow({ initialStep = 'welcome', initialVersion = 1, initialData = {} }: Props) {
  const router = useRouter();
  const isOnline = useOnlineStatus();
  const { isFlushingQueue, queueLength } = useOfflineSync();

  const methods = useForm<OnboardingFormRawData, unknown, OnboardingFormData>({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      taxYear: initialData.taxYear || 2026,
      personal: {
        firstName: initialData.personal?.firstName || '',
        middleName: initialData.personal?.middleName || '',
        lastName: initialData.personal?.lastName || '',
        suffix: initialData.personal?.suffix || null,
        dateOfBirth: initialData.personal?.dateOfBirth || null,
        ssnLast4: initialData.personal?.ssnLast4 || null,
        phone: initialData.personal?.phone || null,
        email: initialData.personal?.email || null,
        isBlind: initialData.personal?.isBlind ?? false,
        isDisabled: initialData.personal?.isDisabled ?? false,
        isUsCitizen: initialData.personal?.isUsCitizen ?? true,
        isResidentAlien: initialData.personal?.isResidentAlien ?? false,
        hasItin: initialData.personal?.hasItin ?? false,
        itinLast4: initialData.personal?.itinLast4 || null,
        metadata: initialData.personal?.metadata || {},
      },
      filing: {
        filingStatus: initialData.filing?.filingStatus || 'single',
        efileConsent: initialData.filing?.efileConsent ?? true,
        priorYearAgiCents: initialData.filing?.priorYearAgiCents ?? 0,
        priorYearPin: initialData.filing?.priorYearPin || null,
        identityProtectionPin: initialData.filing?.identityProtectionPin || null,
        directDepositRouting: initialData.filing?.directDepositRouting || null,
        directDepositAccount: initialData.filing?.directDepositAccount || null,
        directDepositType: initialData.filing?.directDepositType || 'checking',
        metadata: initialData.filing?.metadata || {},
      },
      household: {
        members: (initialData.household?.members || []).map((m) =>
          m ? { ...m, firstName: m.firstName ?? undefined, lastName: m.lastName ?? undefined, middleName: m.middleName ?? undefined, ssnLast4: m.ssnLast4 ?? undefined, dateOfBirth: m.dateOfBirth ?? undefined, monthsLivedInHome: m.monthsLivedInHome ?? undefined, grossIncomeCents: m.grossIncomeCents ?? undefined } : undefined
        ).filter((m): m is NonNullable<typeof m> => m != null),
      },
      state_residency: {
        periods: (initialData.state_residency?.periods || []).map((p) =>
          p ? { ...p, stateCode: p.stateCode ?? undefined, startDate: p.startDate ?? undefined, locality: p.locality ?? undefined, endDate: p.endDate ?? undefined, incomeEarnedInStateCents: p.incomeEarnedInStateCents ?? undefined, localTaxJurisdiction: p.localTaxJurisdiction ?? undefined, reciprocityWithState: p.reciprocityWithState ?? undefined } : undefined
        ).filter((p): p is NonNullable<typeof p> => p != null),
      },
      income: {
        sources: (initialData.income?.sources || []).map((s) =>
          s ? { ...s, amountCents: s.amountCents ?? undefined, payerName: s.payerName ?? undefined, stateCode: s.stateCode ?? undefined, locality: s.locality ?? undefined, recurringFrequency: s.recurringFrequency ?? undefined, taxYearEarned: s.taxYearEarned ?? undefined, description: s.description ?? undefined, confidenceScore: s.confidenceScore ?? undefined, businessProfileId: s.businessProfileId ?? undefined, federalTaxWithheldCents: s.federalTaxWithheldCents ?? undefined, stateTaxWithheldCents: s.stateTaxWithheldCents ?? undefined } : undefined
        ).filter((s): s is NonNullable<typeof s> => s != null),
      },
      business: {
        businesses: initialData.business?.businesses || [],
      },
      assets: {
        assets: (initialData.assets?.assets || []).map((a) =>
          a ? { ...a, description: a.description ?? undefined, acquisitionDate: a.acquisitionDate ?? undefined, acquisitionCostCents: a.acquisitionCostCents ?? undefined, currentValueCents: a.currentValueCents ?? undefined, addressLine1: a.addressLine1 ?? undefined, addressLine2: a.addressLine2 ?? undefined, city: a.city ?? undefined, stateCode: a.stateCode ?? undefined, zipCode: a.zipCode ?? undefined, vehicleYear: a.vehicleYear ?? undefined, vehicleMake: a.vehicleMake ?? undefined, vehicleModel: a.vehicleModel ?? undefined, businessUsePercentage: a.businessUsePercentage ?? undefined, totalMilesDriven: a.totalMilesDriven ?? undefined, businessMilesDriven: a.businessMilesDriven ?? undefined, depreciationMethod: a.depreciationMethod ?? undefined, usefulLifeYears: a.usefulLifeYears ?? undefined, accumulatedDepreciationCents: a.accumulatedDepreciationCents ?? undefined } : undefined
        ).filter((a): a is NonNullable<typeof a> => a != null),
      },
      investments: {
        accounts: initialData.investments?.accounts || [],
      },
      rentals: {
        properties: initialData.rentals?.properties || [],
      },
      deductions: {
        preferences: {
          deductionMethodPreference: initialData.deductions?.preferences?.deductionMethodPreference || 'undecided',
          mortgageInterestCents: initialData.deductions?.preferences?.mortgageInterestCents ?? 0,
          stateLocalTaxesCents: initialData.deductions?.preferences?.stateLocalTaxesCents ?? 0,
          propertyTaxesCents: initialData.deductions?.preferences?.propertyTaxesCents ?? 0,
          charitableCashCents: initialData.deductions?.preferences?.charitableCashCents ?? 0,
          charitableNoncashCents: initialData.deductions?.preferences?.charitableNoncashCents ?? 0,
          medicalExpensesCents: initialData.deductions?.preferences?.medicalExpensesCents ?? 0,
          studentLoanInterestCents: initialData.deductions?.preferences?.studentLoanInterestCents ?? 0,
          educatorExpensesCents: initialData.deductions?.preferences?.educatorExpensesCents ?? 0,
          homeOfficeDeductionCents: initialData.deductions?.preferences?.homeOfficeDeductionCents ?? 0,
          vehicleDeductionCents: initialData.deductions?.preferences?.vehicleDeductionCents ?? 0,
          travelDeductionCents: initialData.deductions?.preferences?.travelDeductionCents ?? 0,
          equipmentDeductionCents: initialData.deductions?.preferences?.equipmentDeductionCents ?? 0,
          otherBusinessDeductionCents: initialData.deductions?.preferences?.otherBusinessDeductionCents ?? 0,
          expenseCategories: initialData.deductions?.preferences?.expenseCategories || [],
          hasHsa: initialData.deductions?.preferences?.hasHsa ?? false,
          hsaContributionCents: initialData.deductions?.preferences?.hsaContributionCents ?? 0,
          hasFsa: initialData.deductions?.preferences?.hasFsa ?? false,
          fsaContributionCents: initialData.deductions?.preferences?.fsaContributionCents ?? 0,
        },
      },
      special_situations: {
        situation: {
          hasForeignAccounts: initialData.special_situations?.situation?.hasForeignAccounts ?? false,
          foreignAccountMaxValueCents: initialData.special_situations?.situation?.foreignAccountMaxValueCents ?? null,
          hasFbarRequirement: initialData.special_situations?.situation?.hasFbarRequirement ?? false,
          hasFatcaRequirement: initialData.special_situations?.situation?.hasFatcaRequirement ?? false,
          foreignCountryCodes: initialData.special_situations?.situation?.foreignCountryCodes || [],
          isClergy: initialData.special_situations?.situation?.isClergy ?? false,
          isMilitary: initialData.special_situations?.situation?.isMilitary ?? false,
          isActiveDuty: initialData.special_situations?.situation?.isActiveDuty ?? false,
          militaryCombatZone: initialData.special_situations?.situation?.militaryCombatZone ?? false,
          isEducator: initialData.special_situations?.situation?.isEducator ?? false,
          isFirstResponder: initialData.special_situations?.situation?.isFirstResponder ?? false,
          hadHealthCoverageGap: initialData.special_situations?.situation?.hadHealthCoverageGap ?? false,
          receivedAdvancePtc: initialData.special_situations?.situation?.receivedAdvancePtc ?? false,
          hadStudentLoans: initialData.special_situations?.situation?.hadStudentLoans ?? false,
          hadEducationExpenses: initialData.special_situations?.situation?.hadEducationExpenses ?? false,
          adoptedChild: initialData.special_situations?.situation?.adoptedChild ?? false,
          receivedEip: initialData.special_situations?.situation?.receivedEip ?? false,
          isAmtLikely: initialData.special_situations?.situation?.isAmtLikely ?? false,
          exercisedIso: initialData.special_situations?.situation?.exercisedIso ?? false,
          hasNetOperatingLoss: initialData.special_situations?.situation?.hasNetOperatingLoss ?? false,
          nolCarryforwardCents: initialData.special_situations?.situation?.nolCarryforwardCents ?? null,
          hasEstimatedTaxPenaltyRisk: initialData.special_situations?.situation?.hasEstimatedTaxPenaltyRisk ?? false,
          hasHobbyIncome: initialData.special_situations?.situation?.hasHobbyIncome ?? false,
          hasGamblingIncome: initialData.special_situations?.situation?.hasGamblingIncome ?? false,
          hasAlimony: initialData.special_situations?.situation?.hasAlimony ?? false,
          alimonyPaidCents: initialData.special_situations?.situation?.alimonyPaidCents ?? 0,
          alimonyReceivedCents: initialData.special_situations?.situation?.alimonyReceivedCents ?? 0,
          divorceDateBefore2019: initialData.special_situations?.situation?.divorceDateBefore2019 ?? false,
        },
      },
    },
    mode: 'onChange',
  });

  const { handleSubmit, getValues, watch, trigger, reset } = methods;
  const watchedValues = useWatch({ control: methods.control });

  const {
    currentStep,
    setCurrentStep,
    saveError,
    setSaveError,
    isSavingDraft,
    isPending,
    startTransition,
    saveStep,
    saveState,
    flushDraft,
  } = usePersistedForm({ initialStep, initialVersion, watch });

  React.useEffect(() => {
    let cancelled = false;

    async function hydrateLocalDraft() {
      const snapshot = await getLocalDraftSnapshot();
      if (cancelled || !snapshot) return;

      const serverHasDraft = Object.keys(initialData).length > 0;
      if (serverHasDraft && isOnline) return;

      reset({
        ...getValues(),
        ...(snapshot.formData as Partial<OnboardingFormRawData>),
      });
      setCurrentStep(snapshot.step);
    }

    hydrateLocalDraft().catch((error) => {
      console.warn('[OnboardingFlow] Failed to hydrate local onboarding draft:', error);
    });

    return () => {
      cancelled = true;
    };
  }, [getValues, initialData, isOnline, reset, setCurrentStep]);

  const goToNextStep = async () => {
    const stepFields = STEP_FIELDS[currentStep];
    if (stepFields.length > 0) {
      const isStepValid = await trigger(stepFields, { shouldFocus: true });
      if (!isStepValid) return;
    }

    const currentIndex = STEP_ORDER.indexOf(currentStep);
    if (currentIndex < STEP_ORDER.length - 1) {
      const nextStep = OnboardingStateMachine.getNextStep(currentStep, getValues());
      const previousStep = currentStep;
      
      // Optimistic transition
      setSaveError(null);
      setCurrentStep(nextStep);
      
      // Save progress
      startTransition(async () => {
        try {
          await saveStep(nextStep, getValues(), previousStep);
        } catch {
          setCurrentStep(previousStep);
        }
      });
    }
  };

  const goToPreviousStep = () => {
    const prevStep = OnboardingStateMachine.getPreviousStep(currentStep, getValues());
    if (prevStep) {
      const previousStep = currentStep;
      setSaveError(null);
      setCurrentStep(prevStep);

      startTransition(async () => {
        try {
          await saveStep(prevStep, getValues(), previousStep);
        } catch {
          setCurrentStep(previousStep);
        }
      });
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
        if (!result.success) {
          setSaveError(result.error);
          return;
        }

        // Clear the offline cache now that everything is committed to the server
        try {
          await clearOnboardingCache();
        } catch (cacheErr) {
          // Non-fatal: log and continue
          console.warn('[OnboardingFlow] Failed to clear offline cache after finalize:', cacheErr);
        }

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
      case 'personal': return <PersonalInfoStep />;
      case 'filing': return <FilingStatusStep />;
      case 'household': return <HouseholdStep />;
      case 'state-residency': return <StateResidencyStep />;
      case 'income': return <IncomeStep />;
      case 'business': return <BusinessStep />;
      case 'assets-investments': return <AssetsInvestmentsStep />;
      case 'rentals': return <RentalsStep />;
      case 'deductions': return <DeductionsStep />;
      case 'special-situations': return <SpecialSituationsStep />;
      case 'complete': return <CompletionStep isSubmitting={isPending} />;
      default: return null;
    }
  };

  const reachableSteps = getReachableSteps(watchedValues as Partial<OnboardingFormRawData>);
  const reachableStepIndex = reachableSteps.indexOf(currentStep);
  const fallbackStepIndex = STEP_ORDER.indexOf(currentStep);
  const progressStepIndex = reachableStepIndex >= 0 ? reachableStepIndex : fallbackStepIndex;
  const progressStepCount = reachableStepIndex >= 0 ? reachableSteps.length : STEP_ORDER.length;
  const progress = ((progressStepIndex + 1) / progressStepCount) * 100;

  return (
    <div className="min-h-screen bg-muted flex flex-col font-sans">
      {/* Offline banner — shown when the browser loses connectivity */}
      <AnimatePresence>
        {!isOnline && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="flex items-center justify-center gap-2 bg-warning/15 px-4 py-2 text-xs font-medium text-warning-foreground dark:text-warning">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              <span>
                You&apos;re offline.{' '}
                {queueLength > 0
                  ? `${queueLength} unsaved change${queueLength !== 1 ? 's' : ''} will sync when you reconnect.`
                  : 'Changes will be saved locally and synced when you reconnect.'}
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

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

          <div className="text-sm font-medium text-muted-foreground w-28 text-right">
            {isFlushingQueue || saveState === 'Syncing' ? (
              <span className="flex items-center justify-end gap-1 text-muted-foreground">
                <Loader2 className="w-3 h-3 animate-spin" /> Syncing
              </span>
            ) : saveState === 'Retrying' ? (
              <span className="flex items-center justify-end gap-1 text-muted-foreground">
                <Loader2 className="w-3 h-3 animate-spin" /> Retrying
              </span>
            ) : isSavingDraft || saveState === 'Saving' ? (
              <span className="flex items-center justify-end gap-1 text-muted-foreground">
                <Loader2 className="w-3 h-3 animate-spin" /> Saving
              </span>
            ) : !isOnline || saveState === 'Offline' ? (
              <span className="flex items-center justify-end gap-1 text-warning">
                <WifiOff className="w-3 h-3" /> Offline
              </span>
            ) : saveState === 'Error' ? (
              <span className="flex items-center justify-end gap-1 text-destructive">
                Retry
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
          <form
            onSubmit={handleSubmit(onSubmit)}
            onBlur={() => {
              void flushDraft();
            }}
            className="w-full flex flex-col min-h-[60vh]"
          >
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
