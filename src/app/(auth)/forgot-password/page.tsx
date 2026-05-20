import Link from 'next/link';
import { BrandLogo } from '@/components/brand/brand-logo';
import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form';
import { Suspense } from 'react';

export const metadata = {
  title: 'Forgot Password | TaxLayer',
  description: 'Reset your TaxLayer password',
};

export default function ForgotPasswordPage() {
  return (
    <div className="space-y-6">
      <BrandLogo priority imageClassName="size-10" />
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Reset password</h1>
        <p className="text-sm text-muted-foreground">
          We will send a password reset link to your email.
        </p>
      </div>

      <Suspense fallback={<div className="h-40 flex items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>}>
        <ForgotPasswordForm />
      </Suspense>

      <div className="text-sm">
        <Link href="/sign-in" className="text-muted-foreground underline underline-offset-4">
          Back to login
        </Link>
      </div>
    </div>
  );
}
