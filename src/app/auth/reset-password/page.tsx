import { Suspense } from 'react';
import { BrandLogo } from '@/components/brand/brand-logo';
import { ResetPasswordSessionGate } from '@/features/auth/components/reset-password-session-gate';

export const metadata = {
  title: 'Choose New Password | TaxLayer',
  description: 'Update your TaxLayer password',
};

export default function ResetPasswordPage() {
  return (
    <div className="space-y-6">
      <BrandLogo priority imageClassName="size-10" />
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Choose a new password</h1>
        <p className="text-sm text-muted-foreground">
          Enter a new password for your TaxLayer account.
        </p>
      </div>

      <Suspense fallback={<div className="flex h-40 items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>}>
        <ResetPasswordSessionGate />
      </Suspense>
    </div>
  );
}
