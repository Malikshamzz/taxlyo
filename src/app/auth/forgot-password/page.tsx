import Link from 'next/link';
import { Suspense } from 'react';
import { BrandLogo } from '@/components/brand/brand-logo';
import { ForgotPasswordOptions } from '@/features/auth/components/forgot-password-options';

export const metadata = {
  title: 'Forgot Password | Taxlyo',
  description: 'Reset your Taxlyo password',
};

export default function ForgotPasswordPage() {
  return (
    <div className="space-y-6">
      <BrandLogo priority imageClassName="size-10" />
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Reset password</h1>
        <p className="text-sm text-muted-foreground">
          Recover your account by email link or phone code.
        </p>
      </div>

      <Suspense fallback={<div className="flex h-40 items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>}>
        <ForgotPasswordOptions />
      </Suspense>

      <div className="text-sm">
        <Link href="/auth/login" className="text-muted-foreground underline underline-offset-4">
          Back to login
        </Link>
      </div>
    </div>
  );
}
