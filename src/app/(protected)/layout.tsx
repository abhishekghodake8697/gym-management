import React from 'react';
import { Navbar } from '@/components/layout/Navbar';
import { requirePageSession } from '@/lib/auth/server-guard';
import { getGymName } from '@/lib/domain/reminders';

export const dynamic = 'force-dynamic';

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageSession();
  const gymName = getGymName();

  return (
    <div className="min-h-screen pb-14">
      <Navbar gymName={gymName} />
      <main className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8">
        {children}
      </main>
    </div>
  );
}
