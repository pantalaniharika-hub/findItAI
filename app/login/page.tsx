'use client';

import type React from 'react';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { createClientOrNull } from '@/lib/supabase/client';
import { getPublicSupabaseEnv } from '@/lib/env';
import { BrandLogo } from '@/components/BrandLogo';
import { Button, Card, Skeleton } from '@/components/ui/primitives';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { configured } = getPublicSupabaseEnv();

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const urlError = searchParams.get('error');
    if (urlError === 'auth_failed') {
      setError('Google sign-in failed or was cancelled. Please try again.');
    } else if (urlError === 'supabase_not_configured') {
      setError('Supabase credentials are missing in .env.local. Configure them to sign in.');
    } else if (urlError) {
      setError(urlError);
    }
  }, [searchParams]);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const supabase = createClientOrNull();
    if (!supabase) {
      setError(
        'Supabase environment variables (NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY) are missing.',
      );
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: { full_name: fullName || email.split('@')[0] },
          },
        });
        if (signUpErr) throw signUpErr;
        if (!data.session) {
          setNotice('Check your email to confirm your account before signing in.');
        } else {
          router.push('/dashboard');
          router.refresh();
        }
      } else {
        const { error: signInErr } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (signInErr) throw signInErr;
        router.push('/dashboard');
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleOAuth = async () => {
    setError(null);
    const { url, anonKey } = getPublicSupabaseEnv();
    const supabase = createClientOrNull();
    if (!supabase) {
      setError('Configure Supabase environment variables first to use Google OAuth.');
      return;
    }

    setLoading(true);
    try {
      const settingsRes = await fetch(`${url}/auth/v1/settings`, {
        headers: { apikey: anonKey },
      }).catch(() => null);

      if (settingsRes?.ok) {
        const settings = (await settingsRes.json()) as { external?: { google?: boolean } };
        if (settings.external?.google === false) {
          throw new Error(
            'Google provider is disabled in your Supabase project. Enable it under Supabase → Authentication → Sign In / Providers → Google (with a Google Cloud Client ID & Secret), or sign up with Email below.',
          );
        }
      }

      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (oauthErr) throw oauthErr;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google OAuth failed.');
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md p-8">
        <div className="mb-7 flex flex-col items-center text-center">
          <BrandLogo href="/" />
          <h1 className="mt-6 text-2xl font-bold tracking-tight text-ink-primary">FindIt AI</h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            {mode === 'login'
              ? 'Sign in with Google or email to access your detective workspace.'
              : 'Create your FindIt AI account.'}
          </p>
        </div>

        {!configured && (
          <div className="mb-5 flex items-start gap-2.5 rounded-control border border-status-warning/30 bg-status-warning/10 p-3.5 text-xs text-status-warning">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
              <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in <code>.env.local</code> to enable
              authentication.
            </span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-control border border-status-error/30 bg-status-error/10 p-3.5 text-xs text-status-error"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="mb-5 flex items-start gap-2.5 rounded-control border border-status-success/30 bg-status-success/10 p-3.5 text-xs text-status-success">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          loading={loading}
          onClick={handleGoogleOAuth}
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.3 0 6.08-1.09 8.11-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.23 1.16-3.25 0-6-2.19-6.98-5.14H1.02v3.14C3.04 21.17 7.19 24 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.02 14.01A7.2 7.2 0 0 1 4.64 12c0-.7.13-1.38.38-2.01V6.85H1.02A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.02 5.15l4-3.14Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.19 0 3.04 2.83 1.02 6.85l4 3.14C6 6.94 8.75 4.75 12 4.75Z"
            />
          </svg>
          Continue with Google
        </Button>

        <div className="my-6 flex items-center gap-3 text-xs text-ink-muted">
          <div className="h-px flex-1 bg-line-subtle" />
          <span>or continue with email</span>
          <div className="h-px flex-1 bg-line-subtle" />
        </div>

        <form onSubmit={handleEmailAuth} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="full-name"
                className="mb-1.5 block text-xs font-medium text-ink-secondary"
              >
                Full name
              </label>
              <input
                id="full-name"
                type="text"
                required
                className="saas-input"
                placeholder="Alex Rivera"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
          )}

          <div>
            <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-ink-secondary">
              Email address
            </label>
            <input
              id="email"
              type="email"
              required
              className="saas-input"
              placeholder="you@institution.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-xs font-medium text-ink-secondary"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={6}
              className="saas-input"
              placeholder="Minimum 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <Button type="submit" size="lg" className="w-full" loading={loading}>
            {mode === 'login' ? 'Sign In' : 'Create Account'}
          </Button>
        </form>

        <p className="mt-6 text-center text-xs text-ink-muted">
          {mode === 'login' ? "Don't have an account?" : 'Already have an account?'}{' '}
          <button
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login');
              setError(null);
            }}
            className="font-semibold text-brand-primary hover:underline"
          >
            {mode === 'login' ? 'Sign up' : 'Sign in'}
          </button>
        </p>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md px-4 py-12">
          <Skeleton className="h-[460px] w-full" />
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
