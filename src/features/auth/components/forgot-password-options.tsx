'use client';

import { useState } from 'react';
import { Mail, Smartphone } from 'lucide-react';
import { ForgotPasswordForm } from '@/features/auth/components/forgot-password-form';
import { PhoneRecoveryRequestForm } from '@/features/auth/components/phone-recovery-request-form';

type RecoveryMethod = 'email' | 'phone';

export function ForgotPasswordOptions() {
  const [method, setMethod] = useState<RecoveryMethod>('email');

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-1">
        <button
          type="button"
          onClick={() => setMethod('email')}
          className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
            method === 'email'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
          aria-pressed={method === 'email'}
        >
          <Mail className="size-4" />
          Email
        </button>
        <button
          type="button"
          onClick={() => setMethod('phone')}
          className={`inline-flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
            method === 'phone'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
          aria-pressed={method === 'phone'}
        >
          <Smartphone className="size-4" />
          Phone
        </button>
      </div>

      {method === 'email' ? <ForgotPasswordForm /> : <PhoneRecoveryRequestForm />}
    </div>
  );
}
