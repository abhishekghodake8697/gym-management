import {
  ExpiringView,
  type ExpiringTab,
} from '@/components/expiring/ExpiringView';
import { GlassErrorState } from '@/components/ui/GlassStates';
import { requirePageSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import { enrichClients } from '@/lib/domain/clients-service';
import { getGymName } from '@/lib/domain/reminders';
import type { ClientWithStatus } from '@/lib/domain/types';
import { logServerError } from '@/lib/server/error-log';
import { readClientStore } from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

const VALID_TABS = new Set<ExpiringTab>(['7', '15', '30', '60', 'expired']);

export default async function ExpiringSoonPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const auth = await requirePageSession();
  const params = await searchParams;
  const rawTab = params.tab ?? '60';
  const initialTab: ExpiringTab = VALID_TABS.has(rawTab as ExpiringTab)
    ? (rawTab as ExpiringTab)
    : '60';

  const todayIST = getTodayIST();
  const gymName = getGymName();

  let clients: ClientWithStatus[] = [];
  let loadError: string | null = null;

  try {
    const { store } = await readClientStore();
    clients = enrichClients(store.clients, todayIST);
  } catch (err) {
    logServerError('ExpiringSoonPage load', err);
    loadError = "Couldn't load expiring memberships. Please try again.";
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Expiring soon
        </h1>
        <GlassErrorState
          title="Could not load expiring memberships"
          message={loadError}
        />
      </div>
    );
  }

  return (
    <ExpiringView
      initialClients={clients}
      todayIST={todayIST}
      gymName={gymName}
      initialTab={initialTab}
      canExportExcel={auth.permissions.canExportExcel}
    />
  );
}
