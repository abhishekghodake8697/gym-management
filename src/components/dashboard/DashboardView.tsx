'use client';

import Link from 'next/link';
import { useCallback, useMemo, useState } from 'react';
import { ArrowRight, Plus, RefreshCw, UserPlus } from 'lucide-react';
import { ClientsTable } from '@/components/clients/ClientsTable';
import {
  LoadSampleDataButton,
  RemoveSampleDataButton,
} from '@/components/clients/LoadSampleDataButton';
import { ExportExcelButton } from '@/components/ui/ExportExcelButton';
import {
  GlassEmptyState,
  GlassErrorState,
  GlassTableSkeleton,
} from '@/components/ui/GlassStates';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatDisplayDate, formatINR } from '@/lib/dates/ist';
import {
  countSampleClients,
  SAMPLE_CLIENT_COUNT,
} from '@/lib/domain/sample-markers';
import type {
  ClientWithStatus,
  DashboardSummary,
  UserPermissions,
} from '@/lib/domain/types';

interface DashboardViewProps {
  initialClients: ClientWithStatus[];
  initialSummary: DashboardSummary;
  initialError?: string | null;
  gymName?: string;
  permissions?: UserPermissions;
}

function deriveSummary(
  clients: ClientWithStatus[],
  todayIST: string
): DashboardSummary {
  const activeClients = clients.filter((c) => c.isActive).length;
  const expiringSoonClients = clients.filter(
    (c) => c.status === 'expiring'
  ).length;
  const expiredClients = clients.filter((c) => c.status === 'expired').length;
  const totalBalanceDue = clients.reduce((sum, c) => sum + c.balanceDue, 0);
  const recentRegistrations = [...clients]
    .sort((a, b) => {
      if (a.joinDate !== b.joinDate) {
        return b.joinDate.localeCompare(a.joinDate);
      }
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, 5);

  return {
    totalClients: clients.length,
    activeClients,
    expiringSoonClients,
    expiredClients,
    totalBalanceDue,
    recentRegistrations,
    todayIST,
  };
}

export function DashboardView({
  initialClients,
  initialSummary,
  initialError = null,
  gymName = 'Tungsten Fitness',
  permissions = {
    canDeleteClients: true,
    canExportExcel: true,
    canBroadcast: true,
    canManageLogins: false,
  },
}: DashboardViewProps) {
  const [clients, setClients] = useState<ClientWithStatus[]>(initialClients);
  const [todayIST, setTodayIST] = useState<string>(initialSummary.todayIST);
  const [error, setError] = useState<string | null>(initialError);
  const [refreshing, setRefreshing] = useState(false);

  const summary = useMemo(
    () => deriveSummary(clients, todayIST),
    [clients, todayIST]
  );

  const sampleClientCount = useMemo(
    () => countSampleClients(clients),
    [clients]
  );

  const refreshData = useCallback(async () => {
    setRefreshing(true);
    setError(null);
    try {
      const res = await fetch('/api/clients', { cache: 'no-store' });
      const data = (await res.json().catch(() => ({}))) as {
        clients?: ClientWithStatus[];
        summary?: DashboardSummary;
        error?: string;
      };
      if (!res.ok || !data.clients || !data.summary) {
        throw new Error(data.error || "Couldn't load clients. Please try again.");
      }
      setClients(data.clients);
      setTodayIST(data.summary.todayIST);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn't refresh clients. Please try again."
      );
    } finally {
      setRefreshing(false);
    }
  }, []);

  const statCards = [
    {
      label: 'Total clients',
      value: summary.totalClients,
      href: '/clients',
      subtext:
        summary.totalBalanceDue > 0
          ? `Balance due: ${formatINR(summary.totalBalanceDue)}`
          : 'All balances settled',
    },
    {
      label: 'Active',
      value: summary.activeClients,
      href: '/clients?status=active',
      subtext: 'Valid memberships today',
    },
    {
      label: 'Expiring in 60 days',
      value: summary.expiringSoonClients,
      href: '/expiring',
      subtext: 'Needs renewal follow-up',
    },
    {
      label: 'Expired',
      value: summary.expiredClients,
      href: '/expiring?tab=expired',
      subtext: 'Ready to win back',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header action bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Dashboard
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Today · {formatDisplayDate(summary.todayIST)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {permissions.canDeleteClients &&
          sampleClientCount < SAMPLE_CLIENT_COUNT ? (
            <LoadSampleDataButton
              className="px-3.5 py-2 text-xs"
              onLoaded={(payload) => {
                setClients(payload.clients);
                setTodayIST(payload.summary.todayIST);
                setError(null);
              }}
            />
          ) : null}
          {permissions.canDeleteClients && sampleClientCount > 0 ? (
            <RemoveSampleDataButton
              sampleCount={sampleClientCount}
              className="px-3.5 py-2 text-xs"
              onRemoved={(payload) => {
                setClients(payload.clients);
                setTodayIST(payload.summary.todayIST);
                setError(null);
              }}
            />
          ) : null}
          {permissions.canExportExcel ? (
            <ExportExcelButton
              label="Export Excel"
              filter="all"
              disabled={clients.length === 0}
              className="px-3.5 py-2 text-xs"
            />
          ) : null}
          <button
            type="button"
            disabled={refreshing}
            onClick={refreshData}
            className="btn-glass inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
            />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          <Link
            href="/clients/new"
            className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Add client
          </Link>
        </div>
      </div>

      {error ? (
        <GlassErrorState
          title="Couldn't load clients"
          message={error}
          onRetry={refreshData}
        />
      ) : null}

      {/* 4 KPI glass cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="glass-card group p-5 transition hover:border-white/25 hover:bg-white/[0.06]"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-300">
                {card.label}
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-teal-300" />
            </div>
            <div className="mt-2.5 text-3xl font-bold tracking-tight text-white">
              {card.value}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-400">
              {card.subtext}
            </div>
          </Link>
        ))}
      </div>

      {refreshing && clients.length === 0 ? (
        <GlassTableSkeleton rows={4} />
      ) : clients.length === 0 && !error ? (
        <GlassEmptyState
          title="No clients registered yet"
          description="Replace your paper registration binder by adding your first gym member, or load sample data for now."
          actionHref="/clients/new"
          actionLabel="+ Add first client"
          secondaryAction={
            permissions.canDeleteClients ? (
              <LoadSampleDataButton
                className="px-4 py-2 text-sm"
                onLoaded={(payload) => {
                  setClients(payload.clients);
                  setTodayIST(payload.summary.todayIST);
                  setError(null);
                }}
              />
            ) : null
          }
        />
      ) : (
        <>
          {/* Recent registrations strip */}
          <section className="glass-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <UserPlus className="h-4.5 w-4.5 text-teal-300" />
                <h2 className="text-base font-semibold text-white">
                  Recent registrations
                </h2>
              </div>
              <Link
                href="/clients"
                className="text-xs font-medium text-teal-300 hover:underline"
              >
                Open full directory →
              </Link>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {summary.recentRegistrations.map((client) => (
                <Link
                  key={client.id}
                  href={`/clients/${encodeURIComponent(client.id)}`}
                  className="glass-card-subtle flex flex-col justify-between p-4 transition hover:border-white/22 hover:bg-white/[0.06]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-400">
                        {client.id}
                      </span>
                      <StatusBadge status={client.status} />
                    </div>
                    <p className="mt-2 truncate text-sm font-semibold text-white">
                      {client.fullName}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {client.plan} · Joined {formatDisplayDate(client.joinDate)}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-white/8 pt-2.5 text-xs">
                    <span className="text-slate-300">
                      {client.daysRemaining}d left
                    </span>
                    {client.balanceDue > 0 ? (
                      <span className="font-medium text-amber-300">
                        Due {formatINR(client.balanceDue)}
                      </span>
                    ) : (
                      <span className="text-emerald-300/90">Paid</span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </section>

          {/* Interactive client table on dashboard */}
          <ClientsTable
            clients={clients}
            title="All clients"
            showControls={true}
            defaultPageSize={10}
            todayIST={todayIST}
            gymName={gymName}
            permissions={permissions}
            onClientUpdated={(updated) =>
              setClients((prev) =>
                prev.map((c) => (c.id === updated.id ? updated : c))
              )
            }
            onClientDeleted={(deletedId) =>
              setClients((prev) => prev.filter((c) => c.id !== deletedId))
            }
          />
        </>
      )}
    </div>
  );
}
