import Link from 'next/link';
import { Suspense } from 'react';
import { BrandLogo } from '@/components/brand/brand-logo';
import { PhoneRecoveryRequestForm } from '@/features/auth/components/phone-recovery-request-form';

export const metadata = {
  title: 'Phone Recovery | Taxlyo',
  description: 'Recover your Taxlyo account with a phone code',
};

export default function PhoneRecoveryPage() {
  return (
    <div className="space-y-6">
      <BrandLogo priority imageClassName="size-10" />
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Recover by phone</h1>
        <p className="text-sm text-muted-foreground">
          We&apos;ll text a secure one-time code to your verified phone number.
        </p>
      </div>

      <Suspense fallback={<div className="flex h-40 items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>}>
        <PhoneRecoveryRequestForm />
      </Suspense>

      <div className="text-sm">
        <Link href="/auth/forgot-password" className="text-muted-foreground underline underline-offset-4">
          Use email instead
        </Link>
      </div>
    </div>
  );
}
