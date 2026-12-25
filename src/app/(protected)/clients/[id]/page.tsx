import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { ClientProfileView } from '@/components/clients/ClientProfileView';
import { GlassErrorState } from '@/components/ui/GlassStates';
import { requirePageSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import { enrichClient } from '@/lib/domain/clients-service';
import { getGymName } from '@/lib/domain/reminders';
import type { ClientWithStatus } from '@/lib/domain/types';
import { logServerError } from '@/lib/server/error-log';
import { readClientStore } from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

export default async function ClientDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const auth = await requirePageSession();
  const { id } = await params;
  const query = await searchParams;
  const initialEdit = query.edit === '1' || query.edit === 'true';
  const decodedId = decodeURIComponent(id);
  const todayIST = getTodayIST();
  const gymName = getGymName();

  let client: ClientWithStatus | null = null;
  let loadError: string | null = null;

  try {
    const { store } = await readClientStore();
    const found = store.clients.find((c) => c.id === decodedId);
    if (found) {
      client = enrichClient(found, todayIST);
    }
  } catch (err) {
    logServerError('ClientDetailPage load', err);
    loadError = "Couldn't load client details. Please try again.";
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <Link
          href="/clients"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to All clients
        </Link>
        <GlassErrorState title="Could not load client profile" message={loadError} />
      </div>
    );
  }

  if (!client) {
    return (
      <div className="glass-card p-8 text-center">
        <h1 className="text-xl font-bold text-white">Client not found</h1>
        <p className="mt-2 text-sm text-slate-400">
          No member with ID <span className="font-mono text-slate-200">{decodedId}</span> exists in your records.
        </p>
        <Link
          href="/clients"
          className="btn-primary mt-5 inline-flex items-center px-4 py-2 text-sm"
        >
          Return to All clients
        </Link>
      </div>
    );
  }

  return (
    <ClientProfileView
      initialClient={client}
      todayIST={todayIST}
      gymName={gymName}
      initialEdit={initialEdit}
      permissions={auth.permissions}
    />
  );
}
