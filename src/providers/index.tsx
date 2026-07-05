'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { ThemeProvider } from './theme-provider';
import { AuthProvider } from './auth-provider';
import { getThemeStorageKey } from '@/lib/theme-storage';

export function Providers({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const storageKey = getThemeStorageKey(pathname);

  return (
    // NOTE: `key` has been intentionally removed from ThemeProvider.
    // Passing `key={storageKey}` caused the entire provider tree to remount on
    // every cross-segment navigation (e.g. marketing → dashboard), creating a
    // fresh next-themes instance that lost the previously selected theme.
    // The `storageKey` prop is still passed so next-themes writes to the correct
    // localStorage bucket; the Zustand themeStore (src/store/themeStore.ts)
    // is the single source of truth that bridges the two zones reactively.
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey={storageKey}
    >
      <AuthProvider>{children}</AuthProvider>
    </ThemeProvider>
  );
}

export { useAuthContext } from './auth-provider';
