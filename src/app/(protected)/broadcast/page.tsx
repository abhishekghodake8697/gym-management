import { BroadcastView } from '@/components/broadcast/BroadcastView';
import { GlassErrorState } from '@/components/ui/GlassStates';
import { requirePageSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import { partitionBroadcastAudience } from '@/lib/domain/broadcast';
import { getGymName } from '@/lib/domain/reminders';
import type { BroadcastRecord } from '@/lib/domain/types';
import { getConfiguredTestEmail } from '@/lib/email/mailer';
import { logServerError } from '@/lib/server/error-log';
import { readClientStore } from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

export default async function BroadcastPage() {
  await requirePageSession();
  const todayIST = getTodayIST();
  const gymName = getGymName();
  const defaultTestEmail = getConfiguredTestEmail();

  let eligibleCount = 0;
  let broadcasts: BroadcastRecord[] = [];
  let loadError: string | null = null;

  try {
    const { store } = await readClientStore();
    const { eligible } = partitionBroadcastAudience(store.clients, todayIST);
    eligibleCount = eligible.length;
    broadcasts = store.broadcasts ?? [];
  } catch (err) {
    logServerError('BroadcastPage load', err);
    loadError = "Couldn't load active members. Please try again.";
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Send a message
        </h1>
        <GlassErrorState title="Couldn't load members" message={loadError} />
      </div>
    );
  }

  return (
    <BroadcastView
      initialEligibleCount={eligibleCount}
      initialBroadcasts={broadcasts}
      gymName={gymName}
      defaultTestEmail={defaultTestEmail}
    />
  );
}
