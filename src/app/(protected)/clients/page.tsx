import Link from 'next/link';
import { Plus } from 'lucide-react';
import {
  ClientsTable,
  type StatusFilterValue,
} from '@/components/clients/ClientsTable';
import {
  LoadSampleDataButton,
  RemoveSampleDataButton,
} from '@/components/clients/LoadSampleDataButton';
import { GlassEmptyState, GlassErrorState } from '@/components/ui/GlassStates';
import { requirePageSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import { enrichClients } from '@/lib/domain/clients-service';
import { getGymName } from '@/lib/domain/reminders';
import {
  countSampleClients,
  SAMPLE_CLIENT_COUNT,
} from '@/lib/domain/sample-markers';
import type { ClientWithStatus } from '@/lib/domain/types';
import { logServerError } from '@/lib/server/error-log';
import { readClientStore } from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

const VALID_STATUS_FILTERS = new Set<StatusFilterValue>([
  'all',
  'active',
  'expiring',
  'expired',
]);

export default async function AllClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const auth = await requirePageSession();
  const params = await searchParams;
  const rawStatus = params.status ?? 'all';
  const initialStatusFilter: StatusFilterValue = VALID_STATUS_FILTERS.has(
    rawStatus as StatusFilterValue
  )
    ? (rawStatus as StatusFilterValue)
    : 'all';

  const todayIST = getTodayIST();
  const gymName = getGymName();
  let clients: ClientWithStatus[] = [];
  let loadError: string | null = null;

  try {
    const { store } = await readClientStore();
    clients = enrichClients(store.clients, todayIST);
  } catch (err) {
    logServerError('AllClientsPage load', err);
    loadError = "Couldn't load clients. Please try again.";
  }

  const sampleClientCount = countSampleClients(clients);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            All clients
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Search, filter, sort, and manage member records
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          {auth.permissions.canDeleteClients &&
          sampleClientCount < SAMPLE_CLIENT_COUNT ? (
            <LoadSampleDataButton className="px-3.5 py-2 text-xs" />
          ) : null}
          {auth.permissions.canDeleteClients && sampleClientCount > 0 ? (
            <RemoveSampleDataButton
              sampleCount={sampleClientCount}
              className="px-3.5 py-2 text-xs"
            />
          ) : null}
          <Link
            href="/clients/new"
            className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            Add client
          </Link>
        </div>
      </div>

      {loadError ? (
        <GlassErrorState
          title="Could not load clients"
          message={loadError}
        />
      ) : clients.length === 0 ? (
        <GlassEmptyState
          title="No clients registered yet"
          description="Start building your digital member directory by registering your first gym client, or load sample data for now."
          actionHref="/clients/new"
          actionLabel="+ Register client"
          secondaryAction={
            auth.permissions.canDeleteClients ? (
              <LoadSampleDataButton className="px-4 py-2 text-sm" />
            ) : null
          }
        />
      ) : (
        <ClientsTable
          clients={clients}
          title="Member directory"
          initialStatusFilter={initialStatusFilter}
          showControls={true}
          defaultPageSize={10}
          todayIST={todayIST}
          gymName={gymName}
          permissions={auth.permissions}
        />
      )}
    </div>
  );
}
