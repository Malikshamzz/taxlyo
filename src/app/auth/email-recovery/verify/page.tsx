import Link from 'next/link';
import { Suspense } from 'react';
import { BrandLogo } from '@/components/brand/brand-logo';
import { EmailRecoveryVerifyForm } from '@/features/auth/components/email-recovery-verify-form';

export const metadata = {
  title: 'Verify Email Code | Taxlyo',
  description: 'Verify your Taxlyo email recovery code',
};

export default function EmailRecoveryVerifyPage() {
  return (
    <div className="space-y-6">
      <BrandLogo priority imageClassName="size-10" />
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Enter recovery code</h1>
        <p className="text-sm text-muted-foreground">
          Verify the code from your email, then choose a new password.
        </p>
      </div>

      <Suspense fallback={<div className="flex h-40 items-center justify-center"><div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" /></div>}>
        <EmailRecoveryVerifyForm />
      </Suspense>

      <div className="text-sm">
        <Link href="/auth/forgot-password" className="text-muted-foreground underline underline-offset-4">
          Back to recovery options
        </Link>
      </div>
    </div>
  );
}
