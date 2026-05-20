import Link from 'next/link';
import { BrandLogo } from '@/components/brand/brand-logo';
import { SignupForm } from '@/features/auth/components/signup-form';
import { Suspense } from 'react';

export const metadata = {
  title: 'Sign Up | TaxLayer',
  description: 'Create a new TaxLayer account',
};

export default function SignUpPage() {
  return (
    <div className="space-y-6">
      <BrandLogo priority imageClassName="size-10" />
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Create account</h1>
        <p className="text-sm text-muted-foreground">
          Start managing your tax work in TaxLayer.
        </p>
      </div>

      <Suspense fallback={<div className="h-40 flex items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>}>
        <SignupForm />
      </Suspense>

      <p className="text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link href="/sign-in" className="font-medium text-foreground underline underline-offset-4">
          Log in
        </Link>
      </p>
    </div>
  );
}
