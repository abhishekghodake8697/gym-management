import { NextResponse } from 'next/server';
import { requireOwnerApiSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import {
  computeDashboardSummary,
  enrichClients,
} from '@/lib/domain/clients-service';
import {
  mergeSampleClients,
  removeSampleClients,
} from '@/lib/domain/sample-seed';
import { logServerError } from '@/lib/server/error-log';
import { mutateClientStore } from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

export async function POST() {
  const auth = await requireOwnerApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const todayIST = getTodayIST();
    const { store, result } = await mutateClientStore(
      (latestStore) => {
        const merged = mergeSampleClients(latestStore, todayIST);
        return {
          nextStore: merged.nextStore,
          result: {
            addedCount: merged.addedCount,
            skippedCount: merged.skippedCount,
          },
        };
      },
      'Load sample client records'
    );

    const clients = enrichClients(store.clients, todayIST);
    const summary = computeDashboardSummary(store.clients, todayIST);

    return NextResponse.json(
      {
        ok: true,
        addedCount: result.addedCount,
        skippedCount: result.skippedCount,
        clients,
        summary,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    logServerError('POST /api/clients/sample', err);
    return NextResponse.json(
      { error: "Couldn't load sample data. Please try again." },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function DELETE() {
  const auth = await requireOwnerApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const todayIST = getTodayIST();
    const { store, result } = await mutateClientStore(
      (latestStore) => {
        const cleaned = removeSampleClients(latestStore);
        return {
          nextStore: cleaned.nextStore,
          result: { removedCount: cleaned.removedCount },
        };
      },
      'Remove sample client records'
    );

    const clients = enrichClients(store.clients, todayIST);
    const summary = computeDashboardSummary(store.clients, todayIST);

    return NextResponse.json(
      {
        ok: true,
        removedCount: result.removedCount,
        clients,
        summary,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    logServerError('DELETE /api/clients/sample', err);
    return NextResponse.json(
      { error: "Couldn't remove sample data. Please try again." },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
