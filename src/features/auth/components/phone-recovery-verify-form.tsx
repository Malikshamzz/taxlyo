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
import { verifyPhoneRecovery } from '@/features/auth/actions/phone-recovery';
import {
  type PhoneRecoveryVerifyInput,
  phoneRecoveryVerifySchema,
} from '@/schemas/auth.schema';

export function PhoneRecoveryVerifyForm() {
  const searchParams = useSearchParams();
  const errorParam = searchParams.get('error');
  const phoneParam = searchParams.get('phone') ?? '';
  const [serverError, setServerError] = useState<string | null>(errorParam);
  const [isPending, startTransition] = useTransition();

  const form = useForm<PhoneRecoveryVerifyInput>({
    resolver: zodResolver(phoneRecoveryVerifySchema),
    defaultValues: {
      phone: phoneParam,
      token: '',
    },
  });
  const phone = useWatch({ control: form.control, name: 'phone' });

  const onSubmit = (data: PhoneRecoveryVerifyInput) => {
    setServerError(null);
    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.append('phone', data.phone);
        formData.append('token', data.token);
        formData.append('redirect', '/auth/reset-password');
        await verifyPhoneRecovery(formData);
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
        <Label htmlFor="phone">Phone number</Label>
        <Input
          id="phone"
          type="tel"
          autoComplete="tel"
          {...form.register('phone')}
          aria-invalid={!!form.formState.errors.phone}
        />
        {form.formState.errors.phone && (
          <p className="text-sm text-destructive">{form.formState.errors.phone.message}</p>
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

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Verify code
      </Button>

      <p className="text-sm text-muted-foreground">
        Didn&apos;t get a code?{' '}
        <Link href={`/auth/phone-recovery?phone=${encodeURIComponent(phone || '')}`} className="font-medium text-foreground underline underline-offset-4">
          Send another
        </Link>
      </p>
    </form>
  );
}
