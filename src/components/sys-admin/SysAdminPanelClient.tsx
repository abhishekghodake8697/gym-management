'use client';

import React, { useCallback, useState, useSyncExternalStore } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  History,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Trash2,
  X,
} from 'lucide-react';
import {
  DeleteManagerDialog,
  ManagerFormModal,
} from '@/components/sys-admin/SysAdminModal';
import { formatISTSlashDate, formatISTTimestamp } from '@/lib/dates/ist';
import { formatPhoneDisplay } from '@/lib/domain/phone';
import { countSampleManagers } from '@/lib/domain/sample-markers';
import type {
  AdminAuditAction,
  AdminAuditEntry,
  FloorManagerPublic,
} from '@/lib/domain/types';

const emptySubscribe = () => () => {};

interface SysAdminPanelClientProps {
  initialAuthenticated: boolean;
  initialManagers: FloorManagerPublic[];
  initialAuditLogs: AdminAuditEntry[];
}

function getAuditBadgeStyle(action: AdminAuditAction): {
  label: string;
  className: string;
} {
  switch (action) {
    case 'added':
      return {
        label: 'ADDED',
        className:
          'border-emerald-500/30 bg-emerald-500/12 text-emerald-400',
      };
    case 'enabled':
      return {
        label: 'ENABLED',
        className:
          'border-emerald-500/30 bg-emerald-500/12 text-emerald-400',
      };
    case 'disabled':
      return {
        label: 'DISABLED',
        className: 'border-amber-500/30 bg-amber-500/12 text-amber-300',
      };
    case 'password_reset':
      return {
        label: 'RESET',
        className: 'border-rose-500/30 bg-rose-500/12 text-rose-300',
      };
    case 'deleted':
      return {
        label: 'DELETED',
        className: 'border-red-500/35 bg-red-500/15 text-red-400',
      };
    case 'edited':
    default:
      return {
        label: 'EDITED',
        className: 'border-slate-500/30 bg-slate-500/12 text-slate-300',
      };
  }
}

export function SysAdminPanelClient({
  initialAuthenticated,
  initialManagers,
  initialAuditLogs,
}: SysAdminPanelClientProps) {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [adminKey, setAdminKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authenticating, setAuthenticating] = useState(false);

  const [managers, setManagers] =
    useState<FloorManagerPublic[]>(initialManagers);
  const [auditLogs, setAuditLogs] =
    useState<AdminAuditEntry[]>(initialAuditLogs);
  const [panelError, setPanelError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [seedingSample, setSeedingSample] = useState(false);
  const [removingSample, setRemovingSample] = useState(false);
  const [confirmRemoveSampleOpen, setConfirmRemoveSampleOpen] = useState(false);
  const [sampleTempPasswordNotice, setSampleTempPasswordNotice] = useState<
    string | null
  >(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [formModal, setFormModal] = useState<{
    mode: 'create' | 'edit';
    manager: FloorManagerPublic | null;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] =
    useState<FloorManagerPublic | null>(null);
  const [deleting, setDeleting] = useState(false);

  const expireToLogin = useCallback((message?: string) => {
    setAuthenticated(false);
    setManagers([]);
    setAuditLogs([]);
    setFormModal(null);
    setDeleteTarget(null);
    setAuthError(
      message || 'Your admin session expired. Enter your super-admin key again.'
    );
  }, []);

  const loadAccounts = useCallback(async () => {
    setRefreshing(true);
    setPanelError(null);
    try {
      const res = await fetch('/api/sys-admin/managers', {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (res.status === 401) {
        expireToLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        managers?: FloorManagerPublic[];
        auditLogs?: AdminAuditEntry[];
        error?: string;
      };
      if (!res.ok || !data.managers) {
        setPanelError(data.error || "Couldn't load floor manager accounts.");
        return;
      }
      setManagers(data.managers);
      setAuditLogs(data.auditLogs ?? []);
    } catch {
      setPanelError("Couldn't refresh accounts. Check your connection.");
    } finally {
      setRefreshing(false);
    }
  }, [expireToLogin]);

  async function handleAuthenticate(event: React.FormEvent) {
    event.preventDefault();
    setAuthError(null);

    if (!adminKey) {
      setAuthError('Enter your super-admin key.');
      return;
    }

    setAuthenticating(true);
    try {
      const res = await fetch('/api/sys-admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ key: adminKey }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setAuthError(data.error || 'Invalid super-admin key.');
        setAuthenticating(false);
        return;
      }

      setAdminKey('');
      setAuthenticated(true);
      await loadAccounts();
    } catch {
      setAuthError("Couldn't authenticate right now. Please try again.");
    } finally {
      setAuthenticating(false);
    }
  }

  async function handleAdminLogout() {
    try {
      await fetch('/api/sys-admin/logout', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } finally {
      setAuthenticated(false);
      setManagers([]);
      setAuditLogs([]);
      setAuthError(null);
    }
  }

  async function handleLoadSampleManagers() {
    setSeedingSample(true);
    setPanelError(null);
    try {
      const res = await fetch('/api/sys-admin/managers/sample', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (res.status === 401) {
        expireToLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        addedCount?: number;
        temporaryPassword?: string | null;
        managers?: FloorManagerPublic[];
        auditLogs?: AdminAuditEntry[];
        error?: string;
      };
      if (!res.ok || !data.managers) {
        setPanelError(data.error || "Couldn't load sample managers.");
        return;
      }
      setManagers(data.managers);
      setAuditLogs(data.auditLogs ?? []);
      if (data.temporaryPassword) {
        setSampleTempPasswordNotice(data.temporaryPassword);
      }
    } catch {
      setPanelError("Couldn't load sample managers. Check your connection.");
    } finally {
      setSeedingSample(false);
    }
  }

  async function handleConfirmRemoveSampleManagers() {
    setRemovingSample(true);
    setPanelError(null);
    try {
      const res = await fetch('/api/sys-admin/managers/sample', {
        method: 'DELETE',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (res.status === 401) {
        expireToLogin();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        removedCount?: number;
        managers?: FloorManagerPublic[];
        auditLogs?: AdminAuditEntry[];
        error?: string;
      };
      if (!res.ok || !data.managers) {
        setPanelError(data.error || "Couldn't remove sample managers.");
        return;
      }
      setManagers(data.managers);
      setAuditLogs(data.auditLogs ?? []);
      setSampleTempPasswordNotice(null);
      setConfirmRemoveSampleOpen(false);
    } catch {
      setPanelError("Couldn't remove sample managers. Check your connection.");
    } finally {
      setRemovingSample(false);
    }
  }

  async function handleToggleStatus(manager: FloorManagerPublic) {
    const nextStatus = manager.status === 'active' ? 'disabled' : 'active';
    setTogglingId(manager.id);
    setPanelError(null);
    try {
      const res = await fetch(
        `/api/sys-admin/managers/${encodeURIComponent(manager.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({ status: nextStatus }),
        }
      );

      if (res.status === 401) {
        expireToLogin();
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        managers?: FloorManagerPublic[];
        auditLogs?: AdminAuditEntry[];
        error?: string;
      };

      if (!res.ok || !data.managers) {
        setPanelError(data.error || "Couldn't update manager status.");
        return;
      }

      setManagers(data.managers);
      setAuditLogs(data.auditLogs ?? []);
    } catch {
      setPanelError("Couldn't update manager status. Check your connection.");
    } finally {
      setTogglingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setPanelError(null);
    try {
      const res = await fetch(
        `/api/sys-admin/managers/${encodeURIComponent(deleteTarget.id)}`,
        {
          method: 'DELETE',
          credentials: 'same-origin',
          cache: 'no-store',
        }
      );

      if (res.status === 401) {
        expireToLogin();
        return;
      }

      const data = (await res.json().catch(() => ({}))) as {
        managers?: FloorManagerPublic[];
        auditLogs?: AdminAuditEntry[];
        error?: string;
      };

      if (!res.ok || !data.managers) {
        setPanelError(data.error || "Couldn't delete floor manager.");
        setDeleting(false);
        return;
      }

      setManagers(data.managers);
      setAuditLogs(data.auditLogs ?? []);
      setDeleteTarget(null);
    } catch {
      setPanelError("Couldn't delete floor manager. Check your connection.");
    } finally {
      setDeleting(false);
    }
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-[#090b12] px-4 py-10 text-slate-100">
        <div className="w-full max-w-[420px]">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#ea0e3f]/30 bg-[#ea0e3f]/12 text-[#f43f5e]">
            <ShieldCheck className="h-6 w-6" />
          </div>

          <h1 className="text-center text-2xl font-bold tracking-tight text-white sm:text-[28px]">
            System Admin Panel
          </h1>
          <p className="mt-1.5 text-center text-sm text-slate-400">
            Restricted access. Enter your super-admin key to continue.
          </p>

          <form
            onSubmit={handleAuthenticate}
            noValidate
            className="mt-7 rounded-2xl border border-white/8 bg-[#121622] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.55)] sm:p-7"
          >
            <label
              htmlFor="super-admin-key-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400"
            >
              SUPER ADMIN KEY
            </label>

            <div className="relative mt-2">
              <input
                id="super-admin-key-input"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                autoFocus
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                disabled={authenticating}
                placeholder="Enter super-admin key..."
                className="w-full rounded-xl border border-white/10 bg-[#0b0e17] py-3 pr-10 pl-3.5 text-sm text-white placeholder:text-slate-500 focus:border-[#e10b3b]/70 focus:outline-none focus:ring-2 focus:ring-[#e10b3b]/20"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={
                  showKey ? 'Hide super-admin key' : 'Show super-admin key'
                }
                className="absolute inset-y-0 right-3 flex items-center text-slate-400 transition hover:text-slate-200"
              >
                {showKey ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>

            {authError ? (
              <div
                role="alert"
                className="mt-3.5 flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>{authError}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={authenticating || !hydrated}
              className="mt-4 w-full rounded-xl bg-[#e10b3b] py-3 text-sm font-semibold text-white shadow-[0_8px_24px_rgba(225,11,59,0.28)] transition hover:bg-[#f01948] active:translate-y-[0.5px] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {authenticating ? 'Authenticating...' : 'Authenticate'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-500">
            This page is not linked anywhere. Access is by direct URL only.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full bg-[#090b12] text-slate-100">
      <div className="mx-auto w-full max-w-[780px] px-4 py-12 sm:px-6">
        {/* Top bar */}
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white sm:text-[22px]">
              Floor Manager Accounts
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {managers.length}{' '}
              {managers.length === 1 ? 'floor manager' : 'floor managers'}{' '}
              registered
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {countSampleManagers(managers) > 0 ? (
              <button
                type="button"
                onClick={() => setConfirmRemoveSampleOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 text-xs font-medium text-rose-300 transition hover:border-rose-400/50 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove sample data
              </button>
            ) : null}

            <button
              type="button"
              onClick={loadAccounts}
              disabled={refreshing}
              aria-label="Refresh floor manager accounts"
              title="Refresh"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#121622] text-slate-300 transition hover:border-white/20 hover:text-white disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={() => setFormModal({ mode: 'create', manager: null })}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#e10b3b] px-4 text-xs font-semibold text-white shadow-[0_6px_20px_rgba(225,11,59,0.25)] transition hover:bg-[#f01948] sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              New Floor Manager
            </button>

            <button
              type="button"
              onClick={handleAdminLogout}
              aria-label="Sign out of System Admin Panel"
              title="Sign out"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#121622] text-slate-400 transition hover:border-[#e10b3b]/40 hover:text-rose-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {panelError ? (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{panelError}</span>
          </div>
        ) : null}

        {sampleTempPasswordNotice ? (
          <div
            role="status"
            className="mt-5 flex items-start justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200"
          >
            <span>
              Sample floor managers created. One-time temporary password:{' '}
              <code className="rounded bg-black/40 px-1.5 py-0.5 font-mono text-white">
                {sampleTempPasswordNotice}
              </code>{' '}
              (required to change on first login).
            </span>
            <button
              type="button"
              onClick={() => setSampleTempPasswordNotice(null)}
              aria-label="Dismiss notice"
              className="rounded p-0.5 text-emerald-300 hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {/* Stacked manager cards */}
        <section aria-label="Floor manager list" className="mt-6 space-y-3.5">
          {managers.length === 0 ? (
            <div className="rounded-2xl border border-white/8 bg-[#121622] px-6 py-10 text-center">
              <p className="text-sm font-medium text-white">
                No floor managers registered yet
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Create an account or load sample accounts so floor managers can log in with a temporary password.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setFormModal({ mode: 'create', manager: null })}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#e10b3b] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#f01948]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Floor Manager
                </button>
                <button
                  type="button"
                  disabled={seedingSample}
                  onClick={handleLoadSampleManagers}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#0b0e17] px-4 py-2 text-xs font-medium text-slate-200 transition hover:border-white/25 hover:text-white disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#fb7185]" />
                  {seedingSample ? 'Loading sample...' : 'Load sample data'}
                </button>
              </div>
            </div>
          ) : (
            managers.map((manager) => {
              const initial =
                manager.fullName.trim().charAt(0).toUpperCase() || 'M';
              const isActive = manager.status === 'active';
              const isToggling = togglingId === manager.id;

              return (
                <div
                  key={manager.id}
                  className="flex flex-col gap-4 rounded-2xl border border-white/8 bg-[#121622] px-5 py-4 transition hover:border-white/15 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#ea0e3f]/35 bg-[#ea0e3f]/15 text-sm font-bold text-[#fb7185]">
                      {initial}
                    </div>

                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-white sm:text-[15px]">
                        {manager.fullName}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-slate-400">
                        @{manager.username} ·{' '}
                        {formatISTSlashDate(manager.createdAt)} ·{' '}
                        {formatPhoneDisplay(manager.phone)}
                        {manager.mustChangePassword ? (
                          <span className="ml-2 text-amber-300/90">
                            · Temp password pending
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-md border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${
                        isActive
                          ? 'border-emerald-500/25 bg-emerald-500/12 text-emerald-400'
                          : 'border-rose-500/25 bg-rose-500/12 text-rose-400'
                      }`}
                    >
                      {isActive ? 'ACTIVE' : 'DISABLED'}
                    </span>

                    <button
                      type="button"
                      disabled={isToggling}
                      onClick={() => handleToggleStatus(manager)}
                      aria-label={
                        isActive
                          ? `Disable ${manager.fullName}`
                          : `Enable ${manager.fullName}`
                      }
                      title={isActive ? 'Disable account' : 'Enable account'}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0b0e17] text-slate-300 transition hover:border-white/20 hover:text-white disabled:opacity-45"
                    >
                      {isActive ? (
                        <ToggleRight className="h-4.5 w-4.5 text-emerald-400" />
                      ) : (
                        <ToggleLeft className="h-4.5 w-4.5 text-slate-400" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setFormModal({ mode: 'edit', manager })
                      }
                      aria-label={`Edit ${manager.fullName}`}
                      title="Edit account"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0b0e17] text-slate-300 transition hover:border-white/20 hover:text-white"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(manager)}
                      aria-label={`Delete ${manager.fullName}`}
                      title="Delete account"
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0b0e17] text-slate-300 transition hover:border-rose-500/40 hover:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </section>

        {/* Audit log section */}
        <section
          aria-label="Admin activity log"
          className="mt-8 rounded-2xl border border-white/8 bg-[#121622] p-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 text-[#fb7185]" />
              <h2 className="text-sm font-semibold text-white">Activity Log</h2>
            </div>
            <span className="text-xs text-slate-400">
              {auditLogs.length} {auditLogs.length === 1 ? 'event' : 'events'}
            </span>
          </div>

          {auditLogs.length === 0 ? (
            <p className="mt-3 text-xs text-slate-400">
              Additions, edits, status changes, password resets, and deletions appear here.
            </p>
          ) : (
            <ul className="glass-scroll mt-3.5 max-h-64 divide-y divide-white/8 overflow-y-auto pr-1">
              {auditLogs.map((entry) => {
                const badge = getAuditBadgeStyle(entry.action);
                return (
                  <li
                    key={entry.id}
                    className="flex flex-col gap-1.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold tracking-wider ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="font-medium text-white">
                        {entry.targetName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        @{entry.targetUsername}
                      </span>
                      <span className="text-slate-400">· {entry.details}</span>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-500">
                      {formatISTTimestamp(entry.timestamp)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {formModal ? (
        <ManagerFormModal
          mode={formModal.mode}
          initialManager={formModal.manager}
          onClose={() => setFormModal(null)}
          onSessionExpired={() => expireToLogin()}
          onSaved={(nextManagers, nextLogs) => {
            setManagers(nextManagers);
            setAuditLogs(nextLogs);
            setFormModal(null);
          }}
        />
      ) : null}

      <DeleteManagerDialog
        manager={deleteTarget}
        deleting={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {confirmRemoveSampleOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="remove-sample-managers-title"
          onClick={() => {
            if (!removingSample) setConfirmRemoveSampleOpen(false);
          }}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#121622] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id="remove-sample-managers-title"
                  className="text-base font-semibold text-white"
                >
                  Remove sample floor managers?
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
                  Removes the {countSampleManagers(managers)} sample floor manager accounts and ends their active sessions. Managers you created manually will stay untouched.
                </p>
              </div>
              <button
                type="button"
                disabled={removingSample}
                onClick={() => setConfirmRemoveSampleOpen(false)}
                aria-label="Close confirmation dialog"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={removingSample}
                onClick={() => setConfirmRemoveSampleOpen(false)}
                className="rounded-xl border border-white/10 bg-[#0b0e17] px-4 py-2 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:text-white disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={removingSample}
                onClick={handleConfirmRemoveSampleManagers}
                className="rounded-xl bg-[#e10b3b] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#f01948] disabled:opacity-55"
              >
                {removingSample ? 'Removing...' : 'Remove sample data'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
