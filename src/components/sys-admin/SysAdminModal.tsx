'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, AlertTriangle, Eye, EyeOff, X } from 'lucide-react';
import {
  createFloorManagerSchema,
  extractZodFieldErrors,
  updateFloorManagerSchema,
} from '@/lib/domain/schemas';
import type {
  AdminAuditEntry,
  FloorManagerPublic,
} from '@/lib/domain/types';

interface ManagerFormModalProps {
  mode: 'create' | 'edit';
  initialManager: FloorManagerPublic | null;
  onClose: () => void;
  onSaved: (managers: FloorManagerPublic[], auditLogs: AdminAuditEntry[]) => void;
  onSessionExpired: () => void;
}

export function ManagerFormModal({
  mode,
  initialManager,
  onClose,
  onSaved,
  onSessionExpired,
}: ManagerFormModalProps) {
  const [fullName, setFullName] = useState(initialManager?.fullName ?? '');
  const [phone, setPhone] = useState(initialManager?.phone ?? '+91 ');
  const [username, setUsername] = useState(initialManager?.username ?? '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [submitting, onClose]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    if (mode === 'create') {
      const payload = {
        fullName,
        phone,
        username,
        temporaryPassword: password,
        confirmPassword,
      };
      const parsed = createFloorManagerSchema.safeParse(payload);
      if (!parsed.success) {
        setFieldErrors(extractZodFieldErrors(parsed.error.issues));
        setError(
          parsed.error.issues[0]?.message || 'Please fix the highlighted fields.'
        );
        return;
      }

      setFieldErrors({});
      setSubmitting(true);
      try {
        const res = await fetch('/api/sys-admin/managers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify(parsed.data),
        });

        if (res.status === 401) {
          onSessionExpired();
          return;
        }

        const data = (await res.json().catch(() => ({}))) as {
          managers?: FloorManagerPublic[];
          auditLogs?: AdminAuditEntry[];
          error?: string;
          fieldErrors?: Record<string, string>;
        };

        if (!res.ok || !data.managers) {
          if (data.fieldErrors) setFieldErrors(data.fieldErrors);
          setError(data.error || "Couldn't create floor manager.");
          setSubmitting(false);
          return;
        }

        onSaved(data.managers, data.auditLogs ?? []);
      } catch {
        setError('Network error. Please try again.');
        setSubmitting(false);
      }
      return;
    }

    if (!initialManager) return;

    const editPayload = {
      fullName,
      phone,
      username,
      ...(password || confirmPassword
        ? { resetPassword: password, confirmResetPassword: confirmPassword }
        : {}),
    };
    const parsedEdit = updateFloorManagerSchema.safeParse(editPayload);
    if (!parsedEdit.success) {
      setFieldErrors(extractZodFieldErrors(parsedEdit.error.issues));
      setError(
        parsedEdit.error.issues[0]?.message ||
          'Please fix the highlighted fields.'
      );
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/sys-admin/managers/${encodeURIComponent(initialManager.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify(parsedEdit.data),
        }
      );

      if (res.status === 401) {
        onSessionExpired();
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        managers?: FloorManagerPublic[];
        auditLogs?: AdminAuditEntry[];
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!res.ok || !data.managers) {
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        setError(data.error || "Couldn't update floor manager.");
        setSubmitting(false);
        return;
      }

      onSaved(data.managers, data.auditLogs ?? []);
    } catch {
      setError('Network error. Please try again.');
      setSubmitting(false);
    }
  }

  const inputClass = (err?: string) =>
    `mt-1.5 w-full rounded-xl border bg-[#0b0e17] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
      err
        ? 'border-rose-500/70 focus:border-rose-400 focus:ring-rose-500/20'
        : 'border-white/10 focus:border-[#e10b3b]/70 focus:ring-[#e10b3b]/20'
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sys-admin-modal-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121622] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="sys-admin-modal-title"
              className="text-lg font-bold text-white"
            >
              {mode === 'create'
                ? 'New Floor Manager'
                : `Edit ${initialManager?.fullName}`}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {mode === 'create'
                ? 'They will be required to change this temporary password at first login.'
                : 'Update account details or reset their temporary password.'}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          <div>
            <label
              htmlFor="fm-fullName"
              className="block text-xs font-medium text-slate-300"
            >
              Full name
            </label>
            <input
              id="fm-fullName"
              type="text"
              autoFocus
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={submitting}
              placeholder="e.g. Rohan Sharma"
              className={inputClass(fieldErrors.fullName)}
            />
            {fieldErrors.fullName ? (
              <p className="mt-1 text-xs text-rose-400">{fieldErrors.fullName}</p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="fm-phone"
                className="block text-xs font-medium text-slate-300"
              >
                Phone (+91)
              </label>
              <input
                id="fm-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                disabled={submitting}
                placeholder="+91 98201 00001"
                className={inputClass(fieldErrors.phone)}
              />
              {fieldErrors.phone ? (
                <p className="mt-1 text-xs text-rose-400">{fieldErrors.phone}</p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="fm-username"
                className="block text-xs font-medium text-slate-300"
              >
                Username
              </label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-500">
                  @
                </span>
                <input
                  id="fm-username"
                  type="text"
                  autoComplete="off"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={submitting}
                  placeholder="manager.a"
                  className={`w-full rounded-xl border bg-[#0b0e17] py-2.5 pr-3.5 pl-7 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 ${
                    fieldErrors.username
                      ? 'border-rose-500/70 focus:border-rose-400 focus:ring-rose-500/20'
                      : 'border-white/10 focus:border-[#e10b3b]/70 focus:ring-[#e10b3b]/20'
                  }`}
                />
              </div>
              {fieldErrors.username ? (
                <p className="mt-1 text-xs text-rose-400">
                  {fieldErrors.username}
                </p>
              ) : null}
            </div>
          </div>

          <div className="border-t border-white/8 pt-3.5">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              {mode === 'create'
                ? 'Temporary credentials'
                : 'Reset temporary password (optional)'}
            </p>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="fm-password"
                  className="block text-xs font-medium text-slate-300"
                >
                  {mode === 'create'
                    ? 'Temporary password'
                    : 'New temporary password'}
                </label>
                <div className="relative">
                  <input
                    id="fm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={submitting}
                    placeholder={
                      mode === 'create'
                        ? 'Minimum 8 characters'
                        : 'Leave blank to keep current password'
                    }
                    className={`${inputClass(
                      fieldErrors.temporaryPassword || fieldErrors.resetPassword
                    )} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                    className="absolute inset-y-0 right-2.5 mt-1.5 flex items-center text-slate-400 transition hover:text-slate-200"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {fieldErrors.temporaryPassword || fieldErrors.resetPassword ? (
                  <p className="mt-1 text-xs text-rose-400">
                    {fieldErrors.temporaryPassword || fieldErrors.resetPassword}
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="fm-confirmPassword"
                  className="block text-xs font-medium text-slate-300"
                >
                  {mode === 'create'
                    ? 'Confirm temporary password'
                    : 'Confirm new temporary password'}
                </label>
                <div className="relative">
                  <input
                    id="fm-confirmPassword"
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={submitting}
                    placeholder="Re-enter temporary password"
                    className={`${inputClass(
                      fieldErrors.confirmPassword ||
                        fieldErrors.confirmResetPassword
                    )} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((prev) => !prev)}
                    aria-label={showConfirm ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-2.5 mt-1.5 flex items-center text-slate-400 transition hover:text-slate-200"
                  >
                    {showConfirm ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                {fieldErrors.confirmPassword ||
                fieldErrors.confirmResetPassword ? (
                  <p className="mt-1 text-xs text-rose-400">
                    {fieldErrors.confirmPassword ||
                      fieldErrors.confirmResetPassword}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-xl border border-white/10 bg-[#0b0e17] px-4 py-2.5 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:text-white disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#e10b3b] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#f01948] disabled:opacity-55"
            >
              {submitting
                ? mode === 'create'
                  ? 'Creating...'
                  : 'Saving...'
                : mode === 'create'
                ? 'Create Floor Manager'
                : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface DeleteManagerDialogProps {
  manager: FloorManagerPublic | null;
  deleting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function DeleteManagerDialog({
  manager,
  deleting,
  onConfirm,
  onCancel,
}: DeleteManagerDialogProps) {
  useEffect(() => {
    if (!manager) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [manager, deleting, onCancel]);

  if (!manager) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-manager-title"
      onClick={() => {
        if (!deleting) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121622] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/35 bg-rose-500/15 text-rose-400">
              <AlertTriangle className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3
                id="delete-manager-title"
                className="text-base font-semibold text-white"
              >
                Delete {manager.fullName}?
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                Remove <span className="font-mono text-xs text-white">@{manager.username}</span>{' '}
                from Floor Manager Accounts? This ends any active sessions for this manager immediately.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={deleting}
            onClick={onCancel}
            className="rounded-xl border border-white/10 bg-[#0b0e17] px-4 py-2 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:text-white disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="rounded-xl bg-[#e10b3b] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#f01948] disabled:opacity-55"
          >
            {deleting ? 'Deleting...' : 'Delete Manager'}
          </button>
        </div>
      </div>
    </div>
  );
}
