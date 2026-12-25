'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { ArrowUpDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatDisplayDate, formatINR } from '@/lib/dates/ist';
import { PLAN_OPTIONS } from '@/lib/domain/constants';
import { formatPhoneDisplay } from '@/lib/domain/phone';
import type { ClientWithStatus, MembershipPlan } from '@/lib/domain/types';

export type StatusFilterValue =
  | 'all'
  | 'valid'
  | 'active'
  | 'expiring'
  | 'expired';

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
}

export function ClientsTable({
  clients,
  title = 'All clients',
  initialStatusFilter = 'all',
  showControls = true,
  defaultPageSize = 10,
}: ClientsTableProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] =
    useState<StatusFilterValue>(initialStatusFilter);
  const [planFilter, setPlanFilter] = useState<MembershipPlan | 'all'>('all');
  const [sortField, setSortField] = useState<SortField>('id');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  const filteredAndSorted = useMemo(() => {
    const query = search.trim().toLowerCase();
    const digitsOnlyQuery = query.replace(/\D/g, '');

    const filtered = clients.filter((client) => {
      if (statusFilter === 'valid' && !client.isActive) return false;
      if (statusFilter === 'active' && client.status !== 'active') return false;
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
      let cmp = 0;
      switch (sortField) {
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
          const scoreA = a.status === 'expired' ? -a.daysOverdue : a.daysRemaining;
          const scoreB = b.status === 'expired' ? -b.daysOverdue : b.daysRemaining;
          cmp = scoreA - scoreB;
          break;
        }
      }
      return sortDirection === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [clients, search, statusFilter, planFilter, sortField, sortDirection]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const pageItems = filteredAndSorted.slice(startIndex, startIndex + pageSize);

  function toggleSort(field: SortField) {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
    setPage(1);
  }

  return (
    <section className="glass-card p-5 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <span className="rounded-full border border-white/12 bg-white/6 px-2.5 py-0.5 text-xs font-medium text-slate-300">
            {filteredAndSorted.length}
          </span>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="relative w-full sm:w-64">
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
              className="glass-input py-2 pr-3.5 pl-9 text-sm"
            />
          </div>

          {showControls ? (
            <>
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as StatusFilterValue);
                  setPage(1);
                }}
                className="glass-input w-full px-3 py-2 text-sm sm:w-44"
              >
                <option value="all" className="bg-slate-900">
                  All statuses
                </option>
                <option value="valid" className="bg-slate-900">
                  All active (valid)
                </option>
                <option value="active" className="bg-slate-900">
                  Active (&gt; 60 days)
                </option>
                <option value="expiring" className="bg-slate-900">
                  Expiring (≤ 60 days)
                </option>
                <option value="expired" className="bg-slate-900">
                  Expired
                </option>
              </select>

              <select
                aria-label="Filter by plan"
                value={planFilter}
                onChange={(e) => {
                  setPlanFilter(e.target.value as MembershipPlan | 'all');
                  setPage(1);
                }}
                className="glass-input w-full px-3 py-2 text-sm sm:w-36"
              >
                <option value="all" className="bg-slate-900">
                  All plans
                </option>
                {PLAN_OPTIONS.map((plan) => (
                  <option key={plan} value={plan} className="bg-slate-900">
                    {plan}
                  </option>
                ))}
              </select>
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
            Try clearing the search query or switching status/plan filters.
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
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs font-medium text-slate-400">
                  <th className="py-3 pr-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('id')}
                      className="inline-flex items-center gap-1 transition hover:text-white"
                    >
                      ID
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-3 pr-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('fullName')}
                      className="inline-flex items-center gap-1 transition hover:text-white"
                    >
                      Name
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-3 pr-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('plan')}
                      className="inline-flex items-center gap-1 transition hover:text-white"
                    >
                      Plan
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-3 pr-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('endDate')}
                      className="inline-flex items-center gap-1 transition hover:text-white"
                    >
                      Ends
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-3 pr-4">
                    <button
                      type="button"
                      onClick={() => toggleSort('daysRemaining')}
                      className="inline-flex items-center gap-1 transition hover:text-white"
                    >
                      Days left
                      <ArrowUpDown className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Action</th>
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
                      <div className="font-medium text-white">
                        {client.fullName}
                      </div>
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
                      <Link
                        href={`/clients/${encodeURIComponent(client.id)}`}
                        className="btn-glass inline-flex items-center px-3.5 py-1.5 text-xs font-medium"
                      >
                        View
                      </Link>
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
              <select
                aria-label="Rows per page"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="glass-input w-20 px-2 py-1 text-xs"
              >
                <option value={10} className="bg-slate-900">
                  10 / pg
                </option>
                <option value={25} className="bg-slate-900">
                  25 / pg
                </option>
                <option value={50} className="bg-slate-900">
                  50 / pg
                </option>
              </select>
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
    </section>
  );
}
