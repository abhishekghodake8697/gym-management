import { DashboardView } from '@/components/dashboard/DashboardView';
import { requirePageSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import {
  computeDashboardSummary,
  enrichClients,
} from '@/lib/domain/clients-service';
import { getGymName } from '@/lib/domain/reminders';
import type { ClientWithStatus, DashboardSummary } from '@/lib/domain/types';
import { logServerError } from '@/lib/server/error-log';
import { readClientStore } from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const auth = await requirePageSession();
  const todayIST = getTodayIST();
  const gymName = getGymName();

  let clients: ClientWithStatus[] = [];
  let summary: DashboardSummary = {
    totalClients: 0,
    activeClients: 0,
    expiringSoonClients: 0,
    expiredClients: 0,
    totalBalanceDue: 0,
    recentRegistrations: [],
    todayIST,
  };
  let loadError: string | null = null;

  try {
    const { store } = await readClientStore();
    clients = enrichClients(store.clients, todayIST);
    summary = computeDashboardSummary(store.clients, todayIST);
  } catch (err) {
    logServerError('DashboardPage load', err);
    loadError = "Couldn't load clients. Please try again.";
  }

  return (
    <DashboardView
      initialClients={clients}
      initialSummary={summary}
      initialError={loadError}
      gymName={gymName}
      permissions={auth.permissions}
    />
  );
}
