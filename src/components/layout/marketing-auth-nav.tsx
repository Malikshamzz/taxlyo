'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { useAuthContext } from '@/providers/auth-provider';
import { UserNav } from '@/components/layout/user-nav';
import { ThemeSwitcher } from '@/components/layout/theme-switcher';

export function MarketingAuthNav() {
  const { user, loading } = useAuthContext();

  if (loading) {
    return <div className="h-8 w-32 rounded-md bg-muted" aria-hidden="true" />;
  }

  if (user) {
    return (
      <div className="flex items-center gap-2">
        <ThemeSwitcher />
        <Button asChild variant="outline">
          <Link href="/dashboard">Dashboard</Link>
        </Button>
        <UserNav />
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <ThemeSwitcher />
      <Button asChild variant="ghost">
        <Link href="/auth/login">Sign In</Link>
      </Button>
      <Button asChild>
        <Link href="/auth/register">Get Started</Link>
      </Button>
    </div>
  );
}
