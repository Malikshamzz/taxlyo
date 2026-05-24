import Link from 'next/link';
import { BrandLogo } from '@/components/brand/brand-logo';

export const metadata = {
  title: 'Check Your Email | TaxLayer',
  description: 'Check your email for the next TaxLayer account step',
};

export default function VerifyEmailPage() {
  return (
    <div className="space-y-6">
      <BrandLogo priority imageClassName="size-10" />
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Check your email</h1>
        <p className="text-sm leading-6 text-muted-foreground">
          If an account exists for that address, we sent the next secure link there.
        </p>
      </div>
      <Link
        href="/auth/login"
        className="inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
      >
        Back to sign in
      </Link>
    </div>
  );
}
