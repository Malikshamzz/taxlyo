import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import {
  TaxIntelligenceProfile,
  ProfileModuleName,
  ProfileModuleDataMap,
} from '@/types/profile.types';

const URL_TO_MODULE_MAP: Record<ProfileModuleName, string> = {
  personal: 'personal',
  filing: 'filing',
  household: 'household',
  income: 'income',
  business: 'business',
  assets: 'assets',
  investments: 'investments',
  rentals: 'rentals',
  state_residency: 'state-residency',
  deductions: 'deductions',
  special_situations: 'special-situations',
};

// Maps ProfileModuleName (snake_case) to the camelCase key on TaxIntelligenceProfile
const MODULE_TO_PROFILE_KEY: Record<ProfileModuleName, keyof TaxIntelligenceProfile> = {
  personal: 'personal',
  filing: 'filing',
  household: 'household',
  income: 'income',
  business: 'business',
  assets: 'assets',
  investments: 'investments',
  rentals: 'rentals',
  state_residency: 'stateResidency',
  deductions: 'deductions',
  special_situations: 'specialSituations',
};

interface ProfileState {
  profile: TaxIntelligenceProfile | null;
  taxYear: number;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;

  // Granular module states
  loadingModules: Record<ProfileModuleName, boolean>;
  savingModules: Record<ProfileModuleName, boolean>;
  moduleErrors: Record<ProfileModuleName, string | null>;
  dirtyModules: Record<ProfileModuleName, boolean>;

  // Actions
  initialize: (profile: TaxIntelligenceProfile) => void;
  loadProfile: (taxYear?: number) => Promise<TaxIntelligenceProfile>;
  saveModule: <TModule extends ProfileModuleName>(
    module: TModule,
    data: ProfileModuleDataMap[TModule],
    isDraft?: boolean
  ) => Promise<void>;
  setModuleData: <TModule extends ProfileModuleName>(
    module: TModule,
    data: ProfileModuleDataMap[TModule]
  ) => void;
  refreshScores: () => Promise<void>;
  clearErrors: () => void;
  resetStore: () => void;
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

const initialModuleFlags = () => ({
  personal: false,
  filing: false,
  household: false,
  income: false,
  business: false,
  assets: false,
  investments: false,
  rentals: false,
  state_residency: false,
  deductions: false,
  special_situations: false,
});

const initialModuleErrors = () => ({
  personal: null,
  filing: null,
  household: null,
  income: null,
  business: null,
  assets: null,
  investments: null,
  rentals: null,
  state_residency: null,
  deductions: null,
  special_situations: null,
});

export const useProfileStore = create<ProfileState>()(
  devtools(
    (set, get) => ({
      profile: null,
      taxYear: 2026,
      isLoading: false,
      isSaving: false,
      error: null,

      loadingModules: initialModuleFlags(),
      savingModules: initialModuleFlags(),
      moduleErrors: initialModuleErrors(),
      dirtyModules: initialModuleFlags(),

      initialize: (profile: TaxIntelligenceProfile) => {
        set({
          profile,
          taxYear: profile.taxYear,
          isLoading: false,
          error: null,
          dirtyModules: initialModuleFlags(),
          moduleErrors: initialModuleErrors(),
        });
      },

      loadProfile: async (taxYear = 2026) => {
        set({ isLoading: true, error: null });
        try {
          const res = await fetch(`/api/profile?taxYear=${taxYear}`);
          if (!res.ok) {
            throw new Error(`Failed to load profile: ${res.statusText}`);
          }
          const { profile } = await res.json();
          set({ profile, taxYear, isLoading: false });
          return profile;
        } catch (err: unknown) {
          const message = getErrorMessage(err, 'Unknown error occurred while loading profile');
          set({ error: message, isLoading: false });
          throw err;
        }
      },

      saveModule: async (module, data, isDraft = true) => {
        const { profile, taxYear } = get();
        if (!profile) {
          throw new Error('No active profile to save module data.');
        }

        // Backup the current module state for rollback on failure
        const profileKey = MODULE_TO_PROFILE_KEY[module];
        const originalModuleData = profile[profileKey];
        const originalScores = {
          completeness: profile.completeness,
          confidence: profile.confidence,
          readiness: profile.readiness,
        };

        // 1. Optimistic Update
        set((state) => {
          if (!state.profile) return {};
          return {
            savingModules: { ...state.savingModules, [module]: true },
            moduleErrors: { ...state.moduleErrors, [module]: null },
            profile: {
              ...state.profile,
              [profileKey]: data, // Optimistically apply
            },
          };
        });

        const urlSegment = URL_TO_MODULE_MAP[module];
        try {
          const res = await fetch(`/api/profile/${urlSegment}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              taxYear,
              isDraft,
              data,
            }),
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.error || `Failed to save ${module} module.`);
          }

          const { scores } = await res.json();

          // 2. Commit Update (update scores and clear dirty/saving flag)
          set((state) => {
            if (!state.profile) return {};
            return {
              savingModules: { ...state.savingModules, [module]: false },
              dirtyModules: { ...state.dirtyModules, [module]: false },
              profile: {
                ...state.profile,
                completeness: {
                  ...state.profile.completeness,
                  overallScore: scores.completeness,
                },
                confidence: {
                  ...state.profile.confidence,
                  overallScore: scores.confidence,
                },
                readiness: {
                  ...state.profile.readiness,
                  overallScore: scores.readiness,
                },
              },
            };
          });

          // Optional: Trigger full score refresh to sync detailed score items
          await get().refreshScores();

        } catch (err: unknown) {
          const message = getErrorMessage(err, 'Failed to save module data');
          // 3. Rollback on Failure
          set((state) => {
            if (!state.profile) return {};
            return {
              savingModules: { ...state.savingModules, [module]: false },
              moduleErrors: { ...state.moduleErrors, [module]: message },
              profile: {
                ...state.profile,
                [profileKey]: originalModuleData, // Rollback data
                completeness: originalScores.completeness,
                confidence: originalScores.confidence,
                readiness: originalScores.readiness,
              },
            };
          });
          throw err;
        }
      },

      setModuleData: (module, data) => {
        const profileKey = MODULE_TO_PROFILE_KEY[module];
        set((state) => {
          if (!state.profile) return {};
          return {
            dirtyModules: { ...state.dirtyModules, [module]: true },
            profile: {
              ...state.profile,
              [profileKey]: data,
            },
          };
        });
      },

      refreshScores: async () => {
        const { profile, taxYear } = get();
        if (!profile) return;

        try {
          const res = await fetch(`/api/profile/completeness?taxYear=${taxYear}`);
          if (res.ok) {
            const { completeness, confidence, readiness } = await res.json();
            set((state) => {
              if (!state.profile) return {};
              return {
                profile: {
                  ...state.profile,
                  completeness,
                  confidence,
                  readiness,
                },
              };
            });
          }
        } catch (err) {
          console.error('Failed to refresh profile scores:', err);
        }
      },

      clearErrors: () => {
        set({
          error: null,
          moduleErrors: initialModuleErrors(),
        });
      },

      resetStore: () => {
        set({
          profile: null,
          taxYear: 2026,
          isLoading: false,
          isSaving: false,
          error: null,
          loadingModules: initialModuleFlags(),
          savingModules: initialModuleFlags(),
          moduleErrors: initialModuleErrors(),
          dirtyModules: initialModuleFlags(),
        });
      },
    }),
    { name: 'taxlayer-profile-store' }
  )
);
