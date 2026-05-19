'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTransition, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { z } from 'zod';
import { resetPassword } from '@/features/auth/actions/reset-password';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Loader2 } from 'lucide-react';

import { ResetPasswordInput, resetPasswordSchema } from '@/schemas/auth.schema';

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const errorParam = searchParams.get('error');

  const [serverError, setServerError] = useState<string | null>(errorParam);
  const [isPending, startTransition] = useTransition();

  const form = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: '',
      confirm_password: '',
    },
  });

  const onSubmit = (data: ResetPasswordInput) => {
    setServerError(null);
    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.append('password', data.password);
        formData.append('confirm_password', data.confirm_password);
        await resetPassword(formData);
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
        <Label htmlFor="password">New Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          {...form.register('password')}
          aria-invalid={!!form.formState.errors.password}
        />
        {form.formState.errors.password && (
          <p className="text-sm text-destructive">{form.formState.errors.password.message}</p>
        )}
      </div>

      <div className="space-y-2">
        <Label htmlFor="confirm_password">Confirm Password</Label>
        <Input
          id="confirm_password"
          type="password"
          autoComplete="new-password"
          {...form.register('confirm_password')}
          aria-invalid={!!form.formState.errors.confirm_password}
        />
        {form.formState.errors.confirm_password && (
          <p className="text-sm text-destructive">{form.formState.errors.confirm_password.message}</p>
        )}
      </div>

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Update password
      </Button>
    </form>
  );
}
