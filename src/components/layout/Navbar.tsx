'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Download, Menu, Plus, X } from 'lucide-react';
import {
  GradientPicker,
  MobileGradientSwatches,
} from '@/components/layout/GradientPicker';
import { useToast } from '@/components/layout/ToastProvider';
import {
  type ActionMenuItem,
  GlassActionMenu,
} from '@/components/ui/GlassDropdown';
import { TAB_SESSION_KEY } from '@/lib/auth/tab-session';
import { downloadExcelFile } from '@/lib/client/download-excel';
import type { UserPermissions } from '@/lib/domain/types';

export function Navbar({
  gymName = 'Tungsten Fitness',
  permissions = {
    canDeleteClients: true,
    canExportExcel: true,
    canBroadcast: true,
    canManageLogins: false,
  },
}: {
  gymName?: string;
  permissions?: UserPermissions;
}) {
  const pathname = usePathname();
  const { showToast } = useToast();
  const [loggingOut, setLoggingOut] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { href: '/', label: 'Dashboard' },
    { href: '/clients', label: 'All clients' },
    { href: '/expiring', label: 'Expiring soon' },
    ...(permissions.canBroadcast
      ? [{ href: '/broadcast', label: 'Broadcast' }]
      : []),
  ];

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    if (href === '/clients') {
      return (
        pathname === '/clients' ||
        (pathname.startsWith('/clients/') && pathname !== '/clients/new')
      );
    }
    return pathname.startsWith(href);
  };

  async function runExport(filter: string, label: string) {
    try {
      const filename = await downloadExcelFile({ filter });
      showToast({
        variant: 'success',
        title: `Downloaded ${label}`,
        description: filename,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: "Couldn't export Excel",
        description:
          err instanceof Error ? err.message : 'Please try again.',
      });
    }
  }

  const exportMenuItems: readonly ActionMenuItem[] = [
    {
      id: 'all',
      label: 'All clients (.xlsx)',
      onSelect: () => void runExport('all', 'all clients'),
    },
    {
      id: 'active',
      label: 'Active clients (.xlsx)',
      onSelect: () => void runExport('active', 'active clients'),
    },
    {
      id: '60',
      label: 'Expiring in 60 days (.xlsx)',
      onSelect: () => void runExport('60', 'expiring in 60 days'),
    },
    {
      id: '30',
      label: 'Expiring in 30 days (.xlsx)',
      onSelect: () => void runExport('30', 'expiring in 30 days'),
    },
    {
      id: '7',
      label: 'Expiring in 7 days (.xlsx)',
      onSelect: () => void runExport('7', 'expiring in 7 days'),
    },
    {
      id: 'expired',
      label: 'Already expired (.xlsx)',
      onSelect: () => void runExport('expired', 'already expired'),
    },
  ];

  async function handleLogout() {
    setLoggingOut(true);
    try {
      sessionStorage.removeItem(TAB_SESSION_KEY);
    } catch {
      // Ignore storage access errors
    }

    try {
      const res = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error('Logout failed');
      }
      window.location.replace('/login');
    } catch {
      showToast({
        variant: 'error',
        title: "Couldn't sign out. Please try again.",
      });
      setLoggingOut(false);
    }
  }

  return (
    <header className="mx-auto w-full max-w-6xl shrink-0 px-4 sm:px-6">
      <nav
        aria-label="Primary"
        className="glass-card flex items-center justify-between px-5 py-3.5"
      >
        <Link
          href="/"
          className="text-base font-bold tracking-tight text-white transition hover:opacity-90 sm:text-lg"
        >
          {gymName}
        </Link>

        {/* Desktop navigation */}
        <div className="hidden items-center gap-1.5 lg:flex xl:gap-2.5">
          {navItems.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-xs font-medium transition xl:px-3.5 xl:py-2 xl:text-sm ${
                  active
                    ? 'border-white/25 bg-white/14 text-white shadow-sm'
                    : 'border-white/12 bg-white/6 text-slate-200 hover:border-white/20 hover:bg-white/11 hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}

          {permissions.canExportExcel ? (
            <GlassActionMenu
              label="Export Excel"
              ariaLabel="Export Excel options"
              icon={<Download className="h-3.5 w-3.5 text-teal-300 xl:h-4 xl:w-4" />}
              triggerClassName="whitespace-nowrap !px-2.5 !py-1.5 !text-xs xl:!px-3.5 xl:!py-2 xl:!text-sm !border-white/12 !bg-white/6 hover:!bg-white/11"
              menuWidth={230}
              items={exportMenuItems}
            />
          ) : null}

          <Link
            href="/clients/new"
            className="btn-primary inline-flex items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-xs xl:px-4 xl:py-2 xl:text-sm"
          >
            <Plus className="h-3.5 w-3.5 xl:h-4 xl:w-4" />
            Add client
          </Link>

          <GradientPicker />

          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="btn-glass whitespace-nowrap px-2.5 py-1.5 text-xs font-medium xl:px-3.5 xl:py-2 xl:text-sm"
          >
            {loggingOut ? 'Signing out...' : 'Log out'}
          </button>
        </div>

        {/* Tablet & Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation menu"
          className="btn-glass inline-flex items-center justify-center p-2 lg:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </nav>

      {/* Tablet & Mobile drawer */}
      {mobileOpen ? (
        <div className="glass-card mt-2.5 flex flex-col gap-2 p-3 lg:hidden">
          {navItems.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`rounded-xl border px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'border-white/25 bg-white/14 text-white'
                    : 'border-white/10 bg-white/5 text-slate-200'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          {permissions.canExportExcel ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void runExport('all', 'all clients');
                }}
                className="btn-glass inline-flex items-center gap-2 px-3.5 py-2.5 text-left text-sm font-medium"
              >
                <Download className="h-4 w-4 text-teal-300" />
                Export all clients (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  void runExport('60', 'expiring in 60 days');
                }}
                className="btn-glass inline-flex items-center gap-2 px-3.5 py-2.5 text-left text-sm font-medium"
              >
                <Download className="h-4 w-4 text-amber-300" />
                Export expiring 60d (.xlsx)
              </button>
            </>
          ) : null}
          <Link
            href="/clients/new"
            onClick={() => setMobileOpen(false)}
            className="btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm"
          >
            <Plus className="h-4 w-4" />
            Add client
          </Link>
          <MobileGradientSwatches />
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="btn-glass px-3.5 py-2.5 text-left text-sm font-medium"
          >
            {loggingOut ? 'Signing out...' : 'Log out'}
          </button>
        </div>
      ) : null}
    </header>
  );
}
