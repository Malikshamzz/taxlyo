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
    <ThemeProvider
      key={storageKey}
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
