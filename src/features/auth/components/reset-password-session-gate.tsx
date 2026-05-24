'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { createClient } from '@/services/supabase/client';
import { ResetPasswordForm } from '@/features/auth/components/reset-password-form';
import { Loader2 } from 'lucide-react';

type RecoveryStatus = 'checking' | 'ready' | 'invalid';

export function ResetPasswordSessionGate() {
  const searchParams = useSearchParams();
  const callbackError = searchParams.get('error');
  const supabase = useMemo(() => createClient(), []);
  const [status, setStatus] = useState<RecoveryStatus>(callbackError ? 'invalid' : 'checking');

  useEffect(() => {
    if (callbackError) return;

    let mounted = true;

    async function verifyRecoverySession() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (mounted) {
        setStatus(session ? 'ready' : 'invalid');
      }
    }

    verifyRecoverySession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;

      if (event === 'PASSWORD_RECOVERY' || session) {
        setStatus('ready');
      } else {
        setStatus('invalid');
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [callbackError, supabase]);

  if (status === 'checking') {
    return (
      <div className="flex min-h-40 items-center justify-center rounded-md border border-border bg-muted/40">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }

  if (status === 'invalid') {
    return (
      <div className="space-y-4">
        <Alert variant="destructive">
          <AlertDescription>
            {callbackError ?? 'This reset link is invalid, expired, or has already been used.'}
          </AlertDescription>
        </Alert>
        <Button asChild className="w-full">
          <Link href="/auth/forgot-password">Request a new reset link</Link>
        </Button>
      </div>
    );
  }

  return <ResetPasswordForm />;
}
