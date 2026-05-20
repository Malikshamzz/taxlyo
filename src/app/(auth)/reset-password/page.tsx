import { BrandLogo } from '@/components/brand/brand-logo';
import { ResetPasswordForm } from '@/features/auth/components/reset-password-form';
import { Suspense } from 'react';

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

      <Suspense fallback={<div className="h-40 flex items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>}>
        <ResetPasswordForm />
      </Suspense>
    </div>
  );
}
