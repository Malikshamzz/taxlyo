/**
 * Zustand theme store — single source of truth for the application theme.
 *
 * Both the `ThemeSwitcher` (topbar) and `PreferencesForm` (settings) read from
 * and write to this store so they stay in sync even across navigation events
 * that would otherwise cause `next-themes`' ThemeProvider to remount.
 *
 * Persistence:
 *  - Uses `zustand/middleware`'s `persist` middleware.
 *  - Writes to `localStorage` under `APP_THEME_STORAGE_KEY` ('taxlyo:app-theme')
 *    so the selected theme survives page refreshes and offline states.
 */

import { create } from 'zustand';
import { devtools, persist } from 'zustand/middleware';
import { APP_THEME_STORAGE_KEY } from '@/lib/theme-storage';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type AppTheme = 'light' | 'dark' | 'system';

interface ThemeState {
  /** The user's chosen theme for the application zone */
  appTheme: AppTheme;

  /**
   * Update the stored theme.
   * Callers are also responsible for calling `setTheme()` from `useTheme()`
   * so that `next-themes` applies the correct class to the <html> element.
   */
  setAppTheme: (theme: AppTheme) => void;
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useThemeStore = create<ThemeState>()(
  devtools(
    persist(
      (set) => ({
        appTheme: 'system',

        setAppTheme: (theme) => {
          set({ appTheme: theme }, false, 'theme/setAppTheme');
        },
      }),
      {
        name: APP_THEME_STORAGE_KEY,
        // Only persist `appTheme` — actions are not serialisable
        partialize: (state) => ({ appTheme: state.appTheme }),
      },
    ),
    { name: 'taxlayer-theme-store' },
  ),
);
