'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from 'lucide-react';
import { RenewFormCard } from '@/components/clients/RenewFormCard';
import { useToast } from '@/components/layout/ToastProvider';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ExportExcelButton } from '@/components/ui/ExportExcelButton';
import {
  type ActionMenuItem,
  type DropdownOption,
  GlassActionMenu,
  GlassSelect,
} from '@/components/ui/GlassDropdown';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatDisplayDate, formatINR, getTodayIST } from '@/lib/dates/ist';
import { PLAN_DROPDOWN_OPTIONS } from '@/lib/domain/constants';
import { formatPhoneDisplay } from '@/lib/domain/phone';
import { buildWhatsAppReminderUrl } from '@/lib/domain/reminders';
import type {
  ClientWithStatus,
  MembershipPlan,
  UserPermissions,
} from '@/lib/domain/types';

export type StatusFilterValue = 'all' | 'active' | 'expiring' | 'expired';

export type SortPreset =
  | 'id_asc'
  | 'ending_soonest'
  | 'name_asc'
  | 'recently_joined';

export type SortField =
  | 'id'
  | 'fullName'
  | 'plan'
  | 'endDate'
  | 'daysRemaining'
  | 'joinDate';

interface ClientsTableProps {
  clients: ClientWithStatus[];
  title?: string;
  initialStatusFilter?: StatusFilterValue;
  showControls?: boolean;
  defaultPageSize?: number;
  todayIST?: string;
  gymName?: string;
  permissions?: UserPermissions;
  onClientUpdated?: (updated: ClientWithStatus) => void;
  onClientDeleted?: (deletedId: string) => void;
}

const PLAN_FILTER_OPTIONS: readonly DropdownOption<MembershipPlan | 'all'>[] = [
  { value: 'all', label: 'All plans' },
  ...PLAN_DROPDOWN_OPTIONS,
];

const SORT_OPTIONS: readonly DropdownOption<SortPreset>[] = [
  { value: 'ending_soonest', label: 'Ending soonest' },
  { value: 'name_asc', label: 'Name, A to Z' },
  { value: 'recently_joined', label: 'Recently joined' },
  { value: 'id_asc', label: 'Member ID' },
];

const PAGE_SIZE_OPTIONS: readonly DropdownOption<'10' | '25' | '50'>[] = [
  { value: '10', label: '10 / pg' },
  { value: '25', label: '25 / pg' },
  { value: '50', label: '50 / pg' },
];

export function ClientsTable({
  clients: propClients,
  title = 'All clients',
  initialStatusFilter = 'all',
  showControls = true,
  defaultPageSize = 10,
  todayIST: propTodayIST,
  gymName = 'Tungsten Fitness',
  permissions = {
    canDeleteClients: true,
    canExportExcel: true,
    canBroadcast: true,
    canManageLogins: false,
  },
  onClientUpdated,
  onClientDeleted,
}: ClientsTableProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const todayIST = propTodayIST || getTodayIST();

  const [patchedById, setPatchedById] = useState<
    Record<string, ClientWithStatus>
  >({});
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());

  const rows = useMemo(() => {
    return propClients
      .filter((client) => !deletedIds.has(client.id))
      .map((client) => patchedById[client.id] ?? client);
  }, [propClients, patchedById, deletedIds]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] =
    useState<StatusFilterValue>(initialStatusFilter);
  const [planFilter, setPlanFilter] = useState<MembershipPlan | 'all'>('all');
  const [sortPreset, setSortPreset] = useState<SortPreset>('ending_soonest');
  const [columnSort, setColumnSort] = useState<{
    field: SortField;
    direction: 'asc' | 'desc';
  } | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(defaultPageSize);

  const [renewTarget, setRenewTarget] = useState<ClientWithStatus | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ClientWithStatus | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  const statusCounts = useMemo(() => {
    return {
      all: rows.length,
      active: rows.filter((c) => c.isActive).length,
      expiring: rows.filter((c) => c.status === 'expiring').length,
      expired: rows.filter((c) => c.status === 'expired').length,
    };
  }, [rows]);

  const statusOptions: readonly DropdownOption<StatusFilterValue>[] = useMemo(
    () => [
      {
        value: 'all',
        label: 'All clients',
        description: String(statusCounts.all),
      },
      {
        value: 'active',
        label: 'Active',
        description: String(statusCounts.active),
      },
      {
        value: 'expiring',
        label: 'Expiring',
        description: String(statusCounts.expiring),
      },
      {
        value: 'expired',
        label: 'Expired',
        description: String(statusCounts.expired),
      },
    ],
    [statusCounts]
  );

  const filteredAndSorted = useMemo(() => {
    const query = search.trim().toLowerCase();
    const digitsOnlyQuery = query.replace(/\D/g, '');

    const filtered = rows.filter((client) => {
      if (statusFilter === 'active' && !client.isActive) return false;
      if (statusFilter === 'expiring' && client.status !== 'expiring')
        return false;
      if (statusFilter === 'expired' && client.status !== 'expired')
        return false;

      if (planFilter !== 'all' && client.plan !== planFilter) return false;

      if (!query) return true;

      const nameMatch = client.fullName.toLowerCase().includes(query);
      const idMatch = client.id.toLowerCase().includes(query);
      const phoneMatch =
        client.phone.toLowerCase().includes(query) ||
        (digitsOnlyQuery.length >= 3 &&
          client.phone.replace(/\D/g, '').includes(digitsOnlyQuery));

      return nameMatch || idMatch || phoneMatch;
    });

    const sorted = [...filtered].sort((a, b) => {
      if (columnSort) {
        let cmp = 0;
        switch (columnSort.field) {
          case 'id':
            cmp = a.id.localeCompare(b.id, undefined, { numeric: true });
            break;
          case 'fullName':
            cmp = a.fullName.localeCompare(b.fullName);
            break;
          case 'plan':
            cmp = a.plan.localeCompare(b.plan);
            break;
          case 'endDate':
            cmp = a.endDate.localeCompare(b.endDate);
            break;
          case 'joinDate':
            cmp = a.joinDate.localeCompare(b.joinDate);
            break;
          case 'daysRemaining': {
            const scoreA =
              a.status === 'expired' ? -a.daysOverdue : a.daysRemaining;
            const scoreB =
              b.status === 'expired' ? -b.daysOverdue : b.daysRemaining;
            cmp = scoreA - scoreB;
            break;
          }
        }
        return columnSort.direction === 'asc' ? cmp : -cmp;
      }

      switch (sortPreset) {
        case 'ending_soonest': {
          if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
          if (a.isActive) return a.endDate.localeCompare(b.endDate);
          return a.daysOverdue - b.daysOverdue;
        }
        case 'name_asc':
          return a.fullName.localeCompare(b.fullName);
        case 'recently_joined': {
          const cmp = b.joinDate.localeCompare(a.joinDate);
          return cmp !== 0 ? cmp : b.createdAt.localeCompare(a.createdAt);
        }
        case 'id_asc':
        default:
          return a.id.localeCompare(b.id, undefined, { numeric: true });
      }
    });

    return sorted;
  }, [rows, search, statusFilter, planFilter, sortPreset, columnSort]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const pageItems = filteredAndSorted.slice(startIndex, startIndex + pageSize);

  function toggleHeaderSort(field: SortField) {
    setColumnSort((prev) => {
      if (prev && prev.field === field) {
        return {
          field,
          direction: prev.direction === 'asc' ? 'desc' : 'asc',
        };
      }
      return { field, direction: 'asc' };
    });
    setPage(1);
  }

  function applyUpdatedClient(updated: ClientWithStatus) {
    if (onClientUpdated) {
      onClientUpdated(updated);
    } else {
      setPatchedById((prev) => ({ ...prev, [updated.id]: updated }));
    }
  }

  async function handleWhatsAppAction(client: ClientWithStatus) {
    const waUrl = buildWhatsAppReminderUrl(client, gymName, todayIST);
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    try {
      const res = await fetch(
        `/api/clients/${encodeURIComponent(client.id)}/remind`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: 'WhatsApp' }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        client?: ClientWithStatus;
      };
      if (res.ok && data.client) {
        applyUpdatedClient(data.client);
        showToast({
          variant: 'success',
          title: `WhatsApp opened for ${client.fullName}`,
          description: 'Reminder date updated.',
        });
      }
    } catch {
      // Non-fatal since wa.me link already opened
    }
  }

  async function handleEmailAction(client: ClientWithStatus) {
    if (!client.email) {
      showToast({
        variant: 'warning',
        title: 'No email on file',
        description: `${client.fullName} does not have an email address saved.`,
      });
      return;
    }

    try {
      const res = await fetch(
        `/api/clients/${encodeURIComponent(client.id)}/remind`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: 'Email' }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        client?: ClientWithStatus;
        error?: string;
      };
      if (!res.ok || !data.client) {
        showToast({
          variant: 'error',
          title: "Couldn't send email",
          description: data.error || 'Please try again.',
        });
        return;
      }

      applyUpdatedClient(data.client);
      showToast({
        variant: 'success',
        title: `Email sent to ${client.fullName}`,
        description: data.client.email,
      });
    } catch {
      showToast({
        variant: 'error',
        title: "Couldn't send email",
        description: 'Check your connection and try again.',
      });
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/clients/${encodeURIComponent(deleteTarget.id)}`,
        { method: 'DELETE' }
      );
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast({
          variant: 'error',
          title: "Couldn't remove client",
          description: data.error || 'Please try again.',
        });
        setDeleting(false);
        return;
      }

      const deletedId = deleteTarget.id;
      if (onClientDeleted) {
        onClientDeleted(deletedId);
      } else {
        setDeletedIds((prev) => new Set(prev).add(deletedId));
      }
      showToast({
        variant: 'success',
        title: 'Client removed',
      });
      setDeleteTarget(null);
    } catch {
      showToast({
        variant: 'error',
        title: "Couldn't remove client",
        description: 'Check your connection and try again.',
      });
    } finally {
      setDeleting(false);
    }
  }

  function buildRowActions(client: ClientWithStatus): readonly ActionMenuItem[] {
    return [
      {
        id: 'view',
        label: 'View profile',
        onSelect: () => router.push(`/clients/${encodeURIComponent(client.id)}`),
      },
      {
        id: 'edit',
        label: 'Edit details',
        onSelect: () =>
          router.push(`/clients/${encodeURIComponent(client.id)}?edit=1`),
      },
      {
        id: 'renew',
        label: 'Renew membership',
        onSelect: () => setRenewTarget(client),
      },
      {
        id: 'whatsapp',
        label: 'Send WhatsApp reminder',
        onSelect: () => void handleWhatsAppAction(client),
      },
      {
        id: 'email',
        label: 'Send email reminder',
        disabled: !client.email,
        onSelect: () => void handleEmailAction(client),
      },
      ...(permissions.canDeleteClients
        ? [
            {
              id: 'delete',
              label: 'Delete client',
              destructive: true,
              onSelect: () => setDeleteTarget(client),
            },
          ]
        : []),
    ];
  }

  return (
    <section className="glass-card p-5 sm:p-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <span className="rounded-full border border-white/12 bg-white/6 px-2.5 py-0.5 text-xs font-medium text-slate-300">
            {filteredAndSorted.length}
          </span>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative w-full sm:w-60">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search name, phone or ID"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, phone or ID"
              className="glass-input py-2.5 pr-3.5 pl-9 text-sm"
            />
          </div>

          {showControls ? (
            <>
              <div className="w-full sm:w-40">
                <GlassSelect
                  ariaLabel="Status"
                  value={statusFilter}
                  options={statusOptions}
                  menuMinWidth={190}
                  onChange={(val) => {
                    setStatusFilter(val);
                    setPage(1);
                  }}
                />
              </div>

              <div className="w-full sm:w-36">
                <GlassSelect
                  ariaLabel="Plan"
                  value={planFilter}
                  options={PLAN_FILTER_OPTIONS}
                  menuMinWidth={180}
                  onChange={(val) => {
                    setPlanFilter(val);
                    setPage(1);
                  }}
                />
              </div>

              <div className="w-full sm:w-44">
                <GlassSelect
                  ariaLabel="Sort by"
                  value={sortPreset}
                  options={SORT_OPTIONS}
                  menuMinWidth={190}
                  alignRight={true}
                  onChange={(val) => {
                    setSortPreset(val);
                    setColumnSort(null);
                    setPage(1);
                  }}
                />
              </div>

              {permissions.canExportExcel ? (
                <ExportExcelButton
                  label="Export Excel"
                  filter={statusFilter}
                  plan={planFilter}
                  q={search}
                  disabled={filteredAndSorted.length === 0}
                  className="w-full px-3.5 py-2.5 text-sm sm:w-auto"
                  successSubtitle={`Exported ${filteredAndSorted.length} ${filteredAndSorted.length === 1 ? 'client' : 'clients'}.`}
                />
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      {pageItems.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-white/8 bg-white/3 px-5 py-12 text-center">
          <p className="text-sm font-medium text-slate-200">
            No clients match your search or filters.
          </p>
          <p className="mt-1 text-xs text-slate-400">
            Try clearing the search query or switching status and plan filters.
          </p>
          {(search || statusFilter !== 'all' || planFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setPlanFilter('all');
                setPage(1);
              }}
              className="btn-glass mt-4 px-4 py-1.5 text-xs font-medium"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs font-medium text-slate-400">
                  <th className="py-3 pr-4">
                    <button
                      type="button"
                      onClick={() => toggleHeaderSort('id')}
                      className="inline-flex items-center gap-1 transition hover:text-white"
                    >
                      ID
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-3 pr-4">
                    <button
                      type="button"
                      onClick={() => toggleHeaderSort('fullName')}
                      className="inline-flex items-center gap-1 transition hover:text-white"
                    >
                      Name
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-3 pr-4">
                    <button
                      type="button"
                      onClick={() => toggleHeaderSort('plan')}
                      className="inline-flex items-center gap-1 transition hover:text-white"
                    >
                      Plan
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-3 pr-4">
                    <button
                      type="button"
                      onClick={() => toggleHeaderSort('endDate')}
                      className="inline-flex items-center gap-1 transition hover:text-white"
                    >
                      Ends
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-3 pr-4">
                    <button
                      type="button"
                      onClick={() => toggleHeaderSort('daysRemaining')}
                      className="inline-flex items-center gap-1 transition hover:text-white"
                    >
                      Days left
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {pageItems.map((client) => (
                  <tr
                    key={client.id}
                    className="transition hover:bg-white/[0.03]"
                  >
                    <td className="py-3.5 pr-4 font-mono text-xs text-slate-300">
                      {client.id}
                    </td>
                    <td className="py-3.5 pr-4">
                      <button
                        type="button"
                        onClick={() =>
                          router.push(`/clients/${encodeURIComponent(client.id)}`)
                        }
                        className="text-left font-medium text-white transition hover:text-[#7aeacf]"
                      >
                        {client.fullName}
                      </button>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                        <span>{formatPhoneDisplay(client.phone)}</span>
                        {client.balanceDue > 0 ? (
                          <span className="rounded border border-amber-400/25 bg-amber-500/12 px-1.5 py-0.2 text-[11px] text-amber-300">
                            Due {formatINR(client.balanceDue)}
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-3.5 pr-4 text-slate-200">{client.plan}</td>
                    <td className="py-3.5 pr-4 text-slate-200">
                      {formatDisplayDate(client.endDate)}
                    </td>
                    <td className="py-3.5 pr-4 font-medium text-slate-100">
                      <span>{client.daysRemaining}</span>
                      {client.status === 'expired' ? (
                        <span className="ml-1.5 text-xs text-rose-300/80">
                          ({client.daysOverdue}d ago)
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3.5 pr-4">
                      <StatusBadge status={client.status} />
                    </td>
                    <td className="py-3.5 text-right">
                      <GlassActionMenu
                        ariaLabel={`Actions for ${client.fullName}`}
                        items={buildRowActions(client)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination footer */}
          <div className="mt-5 flex flex-col gap-3 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span>
                Showing {startIndex + 1}–
                {Math.min(startIndex + pageSize, filteredAndSorted.length)} of{' '}
                {filteredAndSorted.length}
              </span>
              <div className="w-28">
                <GlassSelect
                  ariaLabel="Rows per page"
                  value={String(pageSize) as '10' | '25' | '50'}
                  options={PAGE_SIZE_OPTIONS}
                  triggerClassName="!py-1.5 !px-2.5 !text-xs"
                  onChange={(val) => {
                    setPageSize(Number(val));
                    setPage(1);
                  }}
                />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn-glass inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Prev
              </button>
              <span className="px-2 text-xs text-slate-300">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="btn-glass inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      {/* Quick Renew Modal triggered from Actions menu */}
      {renewTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setRenewTarget(null)}
        >
          <div
            className="relative w-full max-w-md"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setRenewTarget(null)}
              aria-label="Close renewal dialog"
              className="absolute top-4 right-4 z-10 rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <RenewFormCard
              client={renewTarget}
              todayIST={todayIST}
              compactTitle={`Renew · ${renewTarget.fullName}`}
              onCancel={() => setRenewTarget(null)}
              onRenewed={(updated) => {
                applyUpdatedClient(updated);
                setRenewTarget(null);
              }}
            />
          </div>
        </div>
      ) : null}

      {permissions.canDeleteClients ? (
        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title={
            deleteTarget
              ? `Remove ${deleteTarget.fullName} from the client list?`
              : 'Remove client'
          }
          description="This also removes their membership and payment history."
          confirmLabel="Remove"
          loading={deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </section>
  );
}
