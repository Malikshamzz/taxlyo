import Link from 'next/link';
import { BrandLogo } from '@/components/brand/brand-logo';
import { LoginForm } from '@/features/auth/components/login-form';
import { Suspense } from 'react';

export const metadata = {
  title: 'Sign In | TaxLayer',
  description: 'Sign in to your TaxLayer account',
};

export default function SignInPage() {
  return (
    <div className="space-y-6">
      <BrandLogo priority imageClassName="size-10" />
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Log in</h1>
        <p className="text-sm text-muted-foreground">
          Access your TaxLayer dashboard.
        </p>
      </div>

      <Suspense fallback={<div className="h-40 flex items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>}>
        <LoginForm />
      </Suspense>

      <div className="flex items-center justify-between text-sm">
        <Link href="/sign-up" className="font-medium underline underline-offset-4">
          Create account
        </Link>
        <Link href="/forgot-password" className="text-muted-foreground underline underline-offset-4">
          Forgot password?
        </Link>
      </div>
    </div>
  );
}
