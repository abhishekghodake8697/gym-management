import React from 'react';
import { TabSessionGate } from '@/components/auth/TabSessionGate';
import { Navbar } from '@/components/layout/Navbar';
import { ScrollResetContainer } from '@/components/layout/ScrollResetContainer';
import { requirePageSession } from '@/lib/auth/server-guard';
import { getGymName } from '@/lib/domain/reminders';

export const dynamic = 'force-dynamic';

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const auth = await requirePageSession();
  const gymName = getGymName();

  return (
    <TabSessionGate>
      <div
        className="box-border flex h-[100dvh] flex-col overflow-hidden"
        style={{
          paddingBlock: 'var(--page-gap)',
          gap: 'clamp(12px, 2vh, 20px)',
        }}
      >
        <Navbar gymName={gymName} permissions={auth.permissions} />
        <ScrollResetContainer>
          <main className="mx-auto w-full max-w-6xl px-4 sm:px-6">
            {children}
          </main>
        </ScrollResetContainer>
      </div>
    </TabSessionGate>
  );
}
