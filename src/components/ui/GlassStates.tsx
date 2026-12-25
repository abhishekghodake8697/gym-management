'use client';

import React from 'react';
import { AlertCircle, RefreshCw, Users } from 'lucide-react';
import Link from 'next/link';

export function GlassTableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="glass-card p-5 sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-4">
        <div className="h-6 w-36 animate-pulse rounded-lg bg-white/10" />
        <div className="h-10 w-56 animate-pulse rounded-xl bg-white/8" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="h-12 w-full animate-pulse rounded-xl bg-white/5"
          />
        ))}
      </div>
    </div>
  );
}

export function GlassEmptyState({
  title,
  description,
  actionHref,
  actionLabel,
  secondaryAction,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
  secondaryAction?: React.ReactNode;
}) {
  return (
    <div className="glass-card flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/12 bg-white/6 text-slate-300">
        <Users className="h-5 w-5" />
      </div>
      <h3 className="text-base font-semibold text-white">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-slate-400">{description}</p>
      {(actionHref && actionLabel) || secondaryAction ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {actionHref && actionLabel ? (
            <Link
              href={actionHref}
              className="btn-primary inline-flex items-center px-4 py-2 text-sm"
            >
              {actionLabel}
            </Link>
          ) : null}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}

export function GlassErrorState({
  title = "Couldn't load data",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="glass-card border-rose-400/25 p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-400/30 bg-rose-500/15 text-rose-300">
            <AlertCircle className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white">{title}</h3>
            <p className="mt-1 text-sm text-slate-300">{message}</p>
          </div>
        </div>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="btn-glass inline-flex shrink-0 items-center gap-2 px-4 py-2 text-sm font-medium"
          >
            <RefreshCw className="h-4 w-4" />
            Retry
          </button>
        ) : null}
      </div>
    </div>
  );
}
