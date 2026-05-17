import Link from 'next/link';
import { requestPasswordReset } from '@/features/auth/server/mutations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function Page() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Reset password</h1>
        <p className="text-sm text-muted-foreground">
          We will send a password reset link to your email.
        </p>
      </div>

      <form action={requestPasswordReset} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <Button type="submit" className="w-full">
          Send reset link
        </Button>
      </form>

      <Link href="/auth/login" className="text-sm text-muted-foreground underline underline-offset-4">
        Back to login
      </Link>
    </div>
  );
}
