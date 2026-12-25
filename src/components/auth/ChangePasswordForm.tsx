'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { AlertCircle, Eye, EyeOff, KeyRound, LogOut } from 'lucide-react';
import { TAB_SESSION_KEY } from '@/lib/auth/tab-session';
import {
  changePasswordSchema,
  extractZodFieldErrors,
} from '@/lib/domain/schemas';

const emptySubscribe = () => () => {};

interface ChangePasswordFormProps {
  username: string;
  fullName: string;
}

export function ChangePasswordForm({
  username,
  fullName,
}: ChangePasswordFormProps) {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const parsed = changePasswordSchema.safeParse({
      currentPassword,
      newPassword,
      confirmPassword,
    });

    if (!parsed.success) {
      setFieldErrors(extractZodFieldErrors(parsed.error.issues));
      setError(
        parsed.error.issues[0]?.message || 'Please check your password details.'
      );
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify(parsed.data),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!res.ok) {
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        setError(data.error || "Couldn't update password. Please try again.");
        setSubmitting(false);
        return;
      }

      try {
        sessionStorage.setItem(TAB_SESSION_KEY, '1');
      } catch {
        // Ignore storage errors
      }

      window.location.replace('/');
    } catch {
      setError("Couldn't update password. Check your connection and try again.");
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      sessionStorage.removeItem(TAB_SESSION_KEY);
    } catch {
      // Ignore storage errors
    }

    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } finally {
      window.location.replace('/login');
    }
  }

  return (
    <main className="flex min-h-[100dvh] items-center justify-center px-4 py-8">
      <div className="glass-card w-full max-w-[420px] p-7 sm:p-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-300">
            First-time sign in
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">
            Set a new password
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Hi <span className="font-medium text-slate-200">{fullName}</span> (
            <span className="font-mono text-xs text-slate-300">@{username}</span>
            ), replace your temporary password before continuing.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <div>
            <label
              htmlFor="cp-current"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Temporary password
            </label>
            <div className="relative">
              <input
                id="cp-current"
                type={showCurrent ? 'text' : 'password'}
                autoComplete="current-password"
                autoFocus
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={submitting}
                placeholder="Enter temporary password"
                className={`glass-input py-2.5 pr-10 pl-3.5 text-sm ${
                  fieldErrors.currentPassword ? 'glass-input-error' : ''
                }`}
              />
              <button
                type="button"
                onClick={() => setShowCurrent((prev) => !prev)}
                aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 transition hover:text-slate-200"
              >
                {showCurrent ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {fieldErrors.currentPassword ? (
              <p className="mt-1 text-xs text-rose-300">
                {fieldErrors.currentPassword}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="cp-new"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              New password
            </label>
            <div className="relative">
              <input
                id="cp-new"
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={submitting}
                placeholder="Minimum 8 characters"
                className={`glass-input py-2.5 pr-10 pl-3.5 text-sm ${
                  fieldErrors.newPassword ? 'glass-input-error' : ''
                }`}
              />
              <button
                type="button"
                onClick={() => setShowNew((prev) => !prev)}
                aria-label={showNew ? 'Hide new password' : 'Show new password'}
                className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 transition hover:text-slate-200"
              >
                {showNew ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {fieldErrors.newPassword ? (
              <p className="mt-1 text-xs text-rose-300">
                {fieldErrors.newPassword}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="cp-confirm"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Confirm new password
            </label>
            <div className="relative">
              <input
                id="cp-confirm"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={submitting}
                placeholder="Re-enter new password"
                className={`glass-input py-2.5 pr-10 pl-3.5 text-sm ${
                  fieldErrors.confirmPassword ? 'glass-input-error' : ''
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute inset-y-0 right-2.5 flex items-center text-slate-400 transition hover:text-slate-200"
              >
                {showConfirm ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {fieldErrors.confirmPassword ? (
              <p className="mt-1 text-xs text-rose-300">
                {fieldErrors.confirmPassword}
              </p>
            ) : null}
          </div>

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
            <KeyRound className="h-4 w-4" />
            {submitting ? 'Updating password...' : 'Update password & continue'}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-slate-400">
          <span>Signed in as @{username}</span>
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 text-slate-300 transition hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            {loggingOut ? 'Signing out...' : 'Log out'}
          </button>
        </div>
      </div>
    </main>
  );
}
