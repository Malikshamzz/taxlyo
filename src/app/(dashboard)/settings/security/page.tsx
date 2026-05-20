import { SecurityForm } from '@/features/settings/components/security-form';

export const metadata = {
  title: 'Security Settings | TaxLayer',
  description: 'Manage your password and security credentials',
};

export default function SecurityPage() {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">Security Configurations</h2>
        <p className="text-sm text-muted-foreground">
          Update your login password and ensure account protection.
        </p>
      </div>
      <SecurityForm />
    </div>
  );
}
