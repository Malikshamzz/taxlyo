"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { TaxProfile } from "@/services/tax-engine";
import {
  buildCentralTaxProfileState,
  getProfileCompleteness,
  getStateAwareDefaults,
  getTaxProfileRecommendations,
  type CentralTaxProfileState,
  type TaxProfilePlanningState,
} from "./defaults";

interface TaxProfileContextValue {
  state: CentralTaxProfileState;
  profile: TaxProfile;
  planning: TaxProfilePlanningState;
  updateProfile: (patch: Partial<TaxProfile>) => void;
  updatePlanning: (patch: Partial<TaxProfilePlanningState>) => void;
  replaceState: (state: CentralTaxProfileState) => void;
  resetToServerState: () => void;
}

const TaxProfileContext = createContext<TaxProfileContextValue | null>(null);

function getStorageKey(profileId: string | undefined) {
  return `taxlayer:central-tax-profile:${profileId ?? "anonymous"}`;
}

function reviveState(value: string | null): CentralTaxProfileState | null {
  if (!value) return null;

  try {
    const parsed = JSON.parse(value) as CentralTaxProfileState;
    if (parsed?.version !== 1 || !parsed.profile || !parsed.planning) return null;
    return parsed;
  } catch {
    return null;
  }
}

function recalculateState(
  previous: CentralTaxProfileState,
  profile: TaxProfile,
  planning: TaxProfilePlanningState,
  source: CentralTaxProfileState["source"]
): CentralTaxProfileState {
  const defaults = getStateAwareDefaults({
    state: profile.state,
    city: planning.locality,
    filingStatus: profile.filingStatus,
    businessType: profile.entityType,
    annualRetirementContribution: planning.annualRetirementContribution,
    retirementPlanType: planning.retirementPlanType,
    healthcareDeductionEstimate: planning.healthcareDeductionEstimate,
    quarterlyPaymentPreference: planning.quarterlyPaymentPreference,
    taxOptimizationGoals: planning.goals,
    aiPersonalizationEnabled: planning.aiPersonalizationEnabled,
  });

  const updated: CentralTaxProfileState = {
    ...previous,
    source,
    updatedAt: new Date().toISOString(),
    profile,
    planning,
    defaults,
    hydration: getProfileCompleteness({ profile, planning }),
    recommendations: getTaxProfileRecommendations({ profile, defaults, planning }),
  };

  return updated;
}

export function TaxProfileProvider({
  initialState,
  children,
}: {
  initialState?: CentralTaxProfileState;
  children: ReactNode;
}) {
  const serverState = useMemo(
    () => initialState ?? buildCentralTaxProfileState({}, "defaults"),
    [initialState]
  );
  const [state, setState] = useState<CentralTaxProfileState>(() => {
    if (typeof window === "undefined") return serverState;

    const savedState = reviveState(window.localStorage.getItem(getStorageKey(serverState.profile.id)));
    if (savedState && new Date(savedState.updatedAt).getTime() > new Date(serverState.updatedAt).getTime()) {
      return savedState;
    }

    return serverState;
  });

  useEffect(() => {
    window.localStorage.setItem(getStorageKey(state.profile.id), JSON.stringify(state));
  }, [state]);

  const updateProfile = useCallback((patch: Partial<TaxProfile>) => {
    setState((current) =>
      recalculateState(
        current,
        {
          ...current.profile,
          ...patch,
          state: patch.state?.toUpperCase() ?? current.profile.state,
        },
        current.planning,
        "profile"
      )
    );
  }, []);

  const updatePlanning = useCallback((patch: Partial<TaxProfilePlanningState>) => {
    setState((current) => {
      const planning = { ...current.planning, ...patch };
      return recalculateState(current, current.profile, planning, "profile");
    });
  }, []);

  const replaceState = useCallback((nextState: CentralTaxProfileState) => {
    setState(nextState);
  }, []);

  const resetToServerState = useCallback(() => {
    window.localStorage.removeItem(getStorageKey(serverState.profile.id));
    setState(serverState);
  }, [serverState]);

  const value = useMemo<TaxProfileContextValue>(
    () => ({
      state,
      profile: state.profile,
      planning: state.planning,
      updateProfile,
      updatePlanning,
      replaceState,
      resetToServerState,
    }),
    [replaceState, resetToServerState, state, updatePlanning, updateProfile]
  );

  return <TaxProfileContext.Provider value={value}>{children}</TaxProfileContext.Provider>;
}

export function useTaxProfileState() {
  const context = useContext(TaxProfileContext);
  if (!context) {
    throw new Error("useTaxProfileState must be used within TaxProfileProvider");
  }

  return context;
}

export function useOptionalTaxProfileState() {
  return useContext(TaxProfileContext);
}
