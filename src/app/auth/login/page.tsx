import Link from 'next/link';
import { loginUser } from '@/features/auth/server/mutations';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface LoginPageProps {
  searchParams: Promise<{
    redirect?: string;
  }>;
}

export default async function Page({ searchParams }: LoginPageProps) {
  const { redirect } = await searchParams;

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-bold">Log in</h1>
        <p className="text-sm text-muted-foreground">
          Access your TaxLayer dashboard.
        </p>
      </div>

      <form action={loginUser} className="space-y-4">
        <input type="hidden" name="redirect" value={redirect ?? '/dashboard'} />
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <Button type="submit" className="w-full">
          Log in
        </Button>
      </form>

      <div className="flex items-center justify-between text-sm">
        <Link href="/auth/register" className="font-medium underline underline-offset-4">
          Create account
        </Link>
        <Link href="/auth/forgot-password" className="text-muted-foreground underline underline-offset-4">
          Forgot password?
        </Link>
      </div>
    </div>
  );
}
