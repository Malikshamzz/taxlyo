'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { createClient } from '@/services/supabase/client';

export function OAuthButtons() {
  const [isLoading, setIsLoading] = useState<string | null>(null);
  const supabase = createClient();

  const handleOAuthLogin = async (provider: 'google' | 'github') => {
    setIsLoading(provider);
    
    // Determine redirect URL
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const redirectUrl = `${origin}/api/auth/callback`;

    await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: redirectUrl,
      },
    });
    
    // Note: We don't need to unset isLoading because the page will redirect
  };

  return (
    <div className="grid grid-cols-2 gap-4">
      <Button
        variant="outline"
        onClick={() => handleOAuthLogin('google')}
        disabled={!!isLoading}
      >
        {isLoading === 'google' ? 'Redirecting...' : 'Google'}
      </Button>
      <Button
        variant="outline"
        onClick={() => handleOAuthLogin('github')}
        disabled={!!isLoading}
      >
        {isLoading === 'github' ? 'Redirecting...' : 'GitHub'}
      </Button>
    </div>
  );
}
