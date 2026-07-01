'use client';

import { useState, useTransition } from 'react';
import { useSearchParams } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { requestPhoneRecovery } from '@/features/auth/actions/phone-recovery';
import {
  type PhoneRecoveryRequestInput,
  phoneRecoveryRequestSchema,
} from '@/schemas/auth.schema';

export function PhoneRecoveryRequestForm() {
  const searchParams = useSearchParams();
  const errorParam = searchParams.get('error');
  const phoneParam = searchParams.get('phone') ?? '';
  const [serverError, setServerError] = useState<string | null>(errorParam);
  const [isPending, startTransition] = useTransition();

  const form = useForm<PhoneRecoveryRequestInput>({
    resolver: zodResolver(phoneRecoveryRequestSchema),
    defaultValues: {
      phone: phoneParam,
    },
  });

  const onSubmit = (data: PhoneRecoveryRequestInput) => {
    setServerError(null);
    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.append('phone', data.phone);
        await requestPhoneRecovery(formData);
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
          placeholder="+14155552671"
          {...form.register('phone')}
          aria-invalid={!!form.formState.errors.phone}
        />
        {form.formState.errors.phone && (
          <p className="text-sm text-destructive">{form.formState.errors.phone.message}</p>
        )}
      </div>

      <p className="text-sm leading-6 text-muted-foreground">
        We&apos;ll text a one-time code if SMS recovery is enabled for your account.
      </p>

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Send recovery code
      </Button>
    </form>
  );
}
