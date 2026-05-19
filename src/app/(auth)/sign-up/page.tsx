import Link from 'next/link';
import { SignupForm } from '@/features/auth/components/signup-form';

export const metadata = {
  title: 'Sign Up | TaxLayer',
  description: 'Create a new TaxLayer account',
};

export default function SignUpPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Create account</h1>
        <p className="text-sm text-muted-foreground">
          Start managing your tax work in TaxLayer.
        </p>
      </div>

      <SignupForm />

      <p className="text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link href="/sign-in" className="font-medium text-foreground underline underline-offset-4">
          Log in
        </Link>
      </p>
    </div>
  );
}
