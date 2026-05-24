'use client';

import { useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { getAuthCallbackUrl, sanitizeRedirectPath } from '@/lib/env/site-url';
import { createClient } from '@/services/supabase/client';
import { Loader2 } from 'lucide-react';

export function OAuthButtons() {
  const [isLoading, setIsLoading] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);

  const handleOAuthLogin = async (provider: 'google' | 'github') => {
    setIsLoading(provider);
    setAuthError(null);
    const nextPath = sanitizeRedirectPath(searchParams.get('redirect'));
    const redirectUrl = getAuthCallbackUrl(nextPath);

    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: redirectUrl,
      },
    });

    if (error) {
      setAuthError(error.message);
      setIsLoading(null);
    }
  };

  return (
    <div className="space-y-3">
      {authError && (
        <Alert variant="destructive">
          <AlertDescription>{authError}</AlertDescription>
        </Alert>
      )}
      <div className="grid grid-cols-2 gap-4">
        <Button
          variant="outline"
          type="button"
          onClick={() => handleOAuthLogin('google')}
          disabled={!!isLoading}
        >
          {isLoading === 'google' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Google
        </Button>
        <Button
          variant="outline"
          type="button"
          onClick={() => handleOAuthLogin('github')}
          disabled={!!isLoading}
        >
          {isLoading === 'github' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          GitHub
        </Button>
      </div>
    </div>
  );
}
