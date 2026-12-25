import type { MembershipStatus } from '@/lib/domain/types';

export function StatusBadge({
  status,
  label,
}: {
  status: MembershipStatus;
  label?: string;
}) {
  const defaultLabel =
    status === 'active'
      ? 'Active'
      : status === 'expiring'
      ? 'Expiring'
      : 'Expired';

  const classes =
    status === 'active'
      ? 'border-emerald-400/25 bg-emerald-500/15 text-emerald-300'
      : status === 'expiring'
      ? 'border-amber-400/25 bg-amber-500/15 text-amber-300'
      : 'border-rose-400/30 bg-rose-500/15 text-rose-300';

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-wide ${classes}`}
    >
      {label ?? defaultLabel}
    </span>
  );
}

export function DaysCircleBadge({
  status,
  daysRemaining,
  daysOverdue,
}: {
  status: MembershipStatus;
  daysRemaining: number;
  daysOverdue: number;
}) {
  if (status === 'expired') {
    return (
      <span className="inline-flex min-w-14 items-center justify-center rounded-full border border-rose-400/30 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-300">
        {daysOverdue}d ago
      </span>
    );
  }

  const classes =
    status === 'expiring'
      ? 'border-amber-400/30 bg-amber-500/15 text-amber-300'
      : 'border-emerald-400/25 bg-emerald-500/15 text-emerald-300';

  return (
    <span
      className={`inline-flex h-6 min-w-7 items-center justify-center rounded-full border px-2 text-xs font-semibold ${classes}`}
    >
      {daysRemaining}
    </span>
  );
}
