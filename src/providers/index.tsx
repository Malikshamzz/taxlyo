'use client';

import type { ReactNode } from 'react';
import { ThemeProvider } from './theme-provider';
import { AuthProvider } from './auth-provider';
import { ToastProvider } from './toast-provider';

/**
 * Root provider composition.
 * Wrap the app once in the root layout — order matters.
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider defaultTheme="system">
      <AuthProvider>
        <ToastProvider>
          {children}
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export { useTheme } from './theme-provider';
export { useAuthContext } from './auth-provider';
export { useToast } from './toast-provider';
