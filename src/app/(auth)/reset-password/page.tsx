import { ResetPasswordForm } from '@/features/auth/components/reset-password-form';

export const metadata = {
  title: 'Choose New Password | TaxLayer',
  description: 'Update your TaxLayer password',
};

export default function ResetPasswordPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Choose a new password</h1>
        <p className="text-sm text-muted-foreground">
          Enter a new password for your TaxLayer account.
        </p>
      </div>

      <ResetPasswordForm />
    </div>
  );
}
