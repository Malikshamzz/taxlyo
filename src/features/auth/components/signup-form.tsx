'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTransition, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { RegisterInput, registerSchema } from '@/schemas/auth.schema';
import { signup } from '@/features/auth/actions/signup';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Loader2 } from 'lucide-react';
import { OAuthButtons } from '@/features/auth/components/oauth-buttons';

export function SignupForm() {
  const searchParams = useSearchParams();
  const errorParam = searchParams.get('error');
  const planParam = searchParams.get('plan');
  const redirectParam = searchParams.get('redirect') ?? (planParam ? `/settings/billing?plan=${planParam}` : null);

  const [serverError, setServerError] = useState<string | null>(errorParam);
  const [isPending, startTransition] = useTransition();

  const form = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      email: '',
      password: '',
      full_name: '',
      confirm_password: '',
    },
  });

  const onSubmit = (data: RegisterInput) => {
    setServerError(null);
    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.append('email', data.email);
        formData.append('password', data.password);
        formData.append('full_name', data.full_name);
        formData.append('confirm_password', data.confirm_password);
        if (redirectParam) {
          formData.append('redirect', redirectParam);
        }
        
        await signup(formData);
      } catch (error) {
        if (error instanceof Error && error.message !== 'NEXT_REDIRECT') {
          setServerError(error.message);
        }
      }
    });
  };

  return (
    <div className="space-y-6">
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        {serverError && (
          <Alert variant="destructive">
            <AlertDescription>{serverError}</AlertDescription>
          </Alert>
        )}

        {planParam && (
          <Alert>
            <AlertDescription>
              Your selected plan will be ready to confirm after account setup.
            </AlertDescription>
          </Alert>
        )}

        <div className="space-y-2">
          <Label htmlFor="full_name">Full Name</Label>
          <Input
            id="full_name"
            autoComplete="name"
            placeholder="John Doe"
            {...form.register('full_name')}
            aria-invalid={!!form.formState.errors.full_name}
          />
          {form.formState.errors.full_name && (
            <p className="text-sm text-destructive">{form.formState.errors.full_name.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            {...form.register('email')}
            aria-invalid={!!form.formState.errors.email}
          />
          {form.formState.errors.email && (
            <p className="text-sm text-destructive">{form.formState.errors.email.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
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
          Create Account
        </Button>
      </form>

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-background px-2 text-muted-foreground">
            Or continue with
          </span>
        </div>
      </div>

      <OAuthButtons />
    </div>
  );
}
