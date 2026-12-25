'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { AlertCircle, Eye, EyeOff, Lock } from 'lucide-react';
import { TAB_SESSION_KEY } from '@/lib/auth/tab-session';

const emptySubscribe = () => () => {};

export function LoginForm({
  initialExpired = false,
}: {
  initialExpired?: boolean;
}) {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(
    initialExpired ? 'You were signed out after 15 minutes of inactivity.' : null
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    try {
      sessionStorage.removeItem(TAB_SESSION_KEY);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (!username.trim() || !password) {
      setError('Enter both your username and password.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ username: username.trim(), password }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        mustChangePassword?: boolean;
      };

      if (!response.ok) {
        setError(data.error || 'Incorrect username or password.');
        setSubmitting(false);
        return;
      }

      try {
        sessionStorage.setItem(TAB_SESSION_KEY, '1');
      } catch {
        // Ignore storage errors
      }

      window.location.replace(data.mustChangePassword ? '/change-password' : '/');
    } catch {
      setError("Couldn't sign in. Check your connection and try again.");
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center px-4 py-8">
      <div className="glass-card w-full max-w-[380px] p-7 sm:p-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Tungsten Fitness
          </h1>
          <p className="mt-1 text-sm text-slate-400">Floor manager sign in</p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div>
            <label
              htmlFor="login-username"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Username
            </label>
            <input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={submitting}
              placeholder="Username"
              className="glass-input px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                placeholder="Password"
                className="glass-input py-2.5 pr-10 pl-3.5 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 transition hover:text-slate-200"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {infoMessage && !error ? (
            <div
              role="status"
              className="rounded-xl border border-amber-400/30 bg-amber-500/12 px-3.5 py-2.5 text-xs text-amber-200"
            >
              {infoMessage}
            </div>
          ) : null}

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-400/30 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
              <span>{error}</span>
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting || !hydrated}
            className="btn-primary mt-2 flex w-full items-center justify-center gap-2 py-2.5 text-sm"
          >
            <Lock className="h-4 w-4" />
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <p className="mt-5 text-xs text-slate-400">Manager access only</p>
      </div>
    </main>
  );
}
