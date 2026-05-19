import Link from 'next/link';
import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form';

export const metadata = {
  title: 'Forgot Password | TaxLayer',
  description: 'Reset your TaxLayer password',
};

export default function ForgotPasswordPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Reset password</h1>
        <p className="text-sm text-muted-foreground">
          We will send a password reset link to your email.
        </p>
      </div>

      <ForgotPasswordForm />

      <div className="text-sm">
        <Link href="/sign-in" className="text-muted-foreground underline underline-offset-4">
          Back to login
        </Link>
      </div>
    </div>
  );
}
