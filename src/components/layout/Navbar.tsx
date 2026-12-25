'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { Menu, Plus, X } from 'lucide-react';
import { useToast } from '@/components/layout/ToastProvider';

export function Navbar({ gymName = 'Tungsten Fitness' }: { gymName?: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();
  const [loggingOut, setLoggingOut] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { href: '/', label: 'Dashboard' },
    { href: '/clients', label: 'All clients' },
    { href: '/expiring', label: 'Expiring soon' },
  ];

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    if (href === '/clients') {
      return pathname === '/clients' || (pathname.startsWith('/clients/') && pathname !== '/clients/new');
    }
    return pathname.startsWith(href);
  };

  async function handleLogout() {
    setLoggingOut(true);
    try {
      const res = await fetch('/api/auth/logout', { method: 'POST' });
      if (!res.ok) {
        throw new Error('Failed to log out cleanly');
      }
      router.push('/login');
      router.refresh();
    } catch {
      showToast({
        variant: 'error',
        title: 'Logout failed',
        description: 'Please refresh the page and try signing out again.',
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
        <div className="hidden items-center gap-2.5 md:flex">
          {navItems.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-xl border px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? 'border-white/25 bg-white/14 text-white shadow-sm'
                    : 'border-white/12 bg-white/6 text-slate-200 hover:border-white/20 hover:bg-white/11 hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}

          <Link
            href="/clients/new"
            className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-sm"
          >
            <Plus className="h-4 w-4" />
            Add client
          </Link>

          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="btn-glass px-3.5 py-2 text-sm font-medium"
          >
            {loggingOut ? 'Signing out...' : 'Log out'}
          </button>
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation menu"
          className="btn-glass inline-flex items-center justify-center p-2 md:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </nav>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="glass-card mt-2.5 flex flex-col gap-2 p-3 md:hidden">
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
          <Link
            href="/clients/new"
            onClick={() => setMobileOpen(false)}
            className="btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm"
          >
            <Plus className="h-4 w-4" />
            Add client
          </Link>
          <button
            type="button"
            disabled={loggingOut}
            onClick={handleLogout}
            className="btn-glass px-3.5 py-2.5 text-sm font-medium text-left"
          >
            {loggingOut ? 'Signing out...' : 'Log out'}
          </button>
        </div>
      ) : null}
    </header>
  );
}
