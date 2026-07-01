'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { verifyEmailRecovery } from '@/features/auth/actions/forgot-password';
import {
  type EmailRecoveryVerifyInput,
  emailRecoveryVerifySchema,
} from '@/schemas/auth.schema';

export function EmailRecoveryVerifyForm() {
  const searchParams = useSearchParams();
  const errorParam = searchParams.get('error');
  const emailParam = searchParams.get('email') ?? '';
  const [serverError, setServerError] = useState<string | null>(errorParam);
  const [isPending, startTransition] = useTransition();

  const form = useForm<EmailRecoveryVerifyInput>({
    resolver: zodResolver(emailRecoveryVerifySchema),
    defaultValues: {
      email: emailParam,
      token: '',
    },
  });
  const email = useWatch({ control: form.control, name: 'email' });

  const onSubmit = (data: EmailRecoveryVerifyInput) => {
    setServerError(null);
    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.append('email', data.email);
        formData.append('token', data.token);
        formData.append('redirect', '/auth/reset-password');
        await verifyEmailRecovery(formData);
      } catch (error) {
        if (error instanceof Error && error.message !== 'NEXT_REDIRECT') {
          setServerError(error.message);
        }
      }
    });
  };

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
      {serverError && (
        <Alert variant="destructive">
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          {...form.register('email')}
          aria-invalid={!!form.formState.errors.email}
        />
        {form.formState.errors.email && (
          <p className="text-sm text-destructive">{form.formState.errors.email.message}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="token">Recovery code</Label>
        <Input
          id="token"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="123456"
          {...form.register('token')}
          aria-invalid={!!form.formState.errors.token}
        />
        {form.formState.errors.token && (
          <p className="text-sm text-destructive">{form.formState.errors.token.message}</p>
        )}
      </div>

      <p className="text-sm leading-6 text-muted-foreground">
        You can enter the code from your email or open the secure reset link in the same message.
      </p>

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Verify code
      </Button>

      <p className="text-sm text-muted-foreground">
        Need a new code?{' '}
        <Link href={`/auth/forgot-password?email=${encodeURIComponent(email || '')}`} className="font-medium text-foreground underline underline-offset-4">
          Send another
        </Link>
      </p>
    </form>
  );
}
