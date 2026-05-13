import { render, type RenderOptions } from '@testing-library/react';
import type { ReactElement, ReactNode } from 'react';

/**
 * Custom render that wraps components with all required providers.
 * Use this instead of raw `render()` in component tests.
 */
function AllProviders({ children }: { children: ReactNode }) {
  // Add providers here as needed (Theme, Auth, Toast, etc.)
  return <>{children}</>;
}

function customRender(ui: ReactElement, options?: Omit<RenderOptions, 'wrapper'>) {
  return render(ui, { wrapper: AllProviders, ...options });
}

export * from '@testing-library/react';
export { customRender as render };
