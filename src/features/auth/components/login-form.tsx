'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTransition, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { LoginInput, loginSchema } from '@/schemas/auth.schema';
import { login } from '@/features/auth/actions/login';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Loader2 } from 'lucide-react';
import { OAuthButtons } from '@/features/auth/components/oauth-buttons';

import { motion } from 'framer-motion';

export function LoginForm() {
  const searchParams = useSearchParams();
  const errorParam = searchParams.get('error');
  const redirectParam = searchParams.get('redirect');

  const [serverError, setServerError] = useState<string | null>(errorParam);
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<'email' | 'phone'>('email');

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      username: '',
      password: '',
    },
  });

  const onSubmit = (data: LoginInput) => {
    setServerError(null);
    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.append('username', data.username);
        formData.append('password', data.password);
        if (redirectParam) {
          formData.append('redirect', redirectParam);
        }
        await login(formData);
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

        <div className="flex rounded-lg border bg-muted p-1 text-muted-foreground">
          <button
            type="button"
            onClick={() => {
              setActiveTab('email');
              form.setValue('username', '');
            }}
            className={`relative w-full rounded-md py-1.5 text-sm font-medium transition-all ${
              activeTab === 'email' ? 'text-foreground font-semibold' : ''
            }`}
          >
            {activeTab === 'email' && (
              <motion.div
                layoutId="active-login-tab"
                className="absolute inset-0 rounded-md bg-background shadow-sm"
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              />
            )}
            <span className="relative z-10">Email Address</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('phone');
              form.setValue('username', '');
            }}
            className={`relative w-full rounded-md py-1.5 text-sm font-medium transition-all ${
              activeTab === 'phone' ? 'text-foreground font-semibold' : ''
            }`}
          >
            {activeTab === 'phone' && (
              <motion.div
                layoutId="active-login-tab"
                className="absolute inset-0 rounded-md bg-background shadow-sm"
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              />
            )}
            <span className="relative z-10">Phone Number</span>
          </button>
        </div>

        <div className="space-y-2">
          <Label htmlFor="username">
            {activeTab === 'email' ? 'Email Address' : 'Phone Number'}
          </Label>
          <Input
            id="username"
            type={activeTab === 'email' ? 'email' : 'text'}
            autoComplete={activeTab === 'email' ? 'email' : 'tel'}
            placeholder={activeTab === 'email' ? 'name@example.com' : '03068498004'}
            {...form.register('username')}
            aria-invalid={!!form.formState.errors.username}
          />
          {form.formState.errors.username && (
            <p className="text-sm text-destructive">{form.formState.errors.username.message}</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            {...form.register('password')}
            aria-invalid={!!form.formState.errors.password}
          />
          {form.formState.errors.password && (
            <p className="text-sm text-destructive">{form.formState.errors.password.message}</p>
          )}
        </div>

        <Button type="submit" className="w-full" disabled={isPending}>
          {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Sign In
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
