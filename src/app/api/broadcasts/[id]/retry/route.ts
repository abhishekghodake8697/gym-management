import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerApiSession } from '@/lib/auth/server-guard';
import { retryBroadcastDeliveries } from '@/lib/domain/broadcast-service';
import { sendReminderEmail } from '@/lib/email/mailer';
import { logServerError } from '@/lib/server/error-log';
import {
  mutateClientStore,
  readClientStore,
} from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await context.params;
    const { store } = await readClientStore();
    const broadcasts = store.broadcasts ?? [];
    const target = broadcasts.find((b) => b.id === id);

    if (!target) {
      return NextResponse.json(
        { error: 'Message not found.' },
        { status: 404 }
      );
    }

    if (target.audience !== 'active_only') {
      return NextResponse.json(
        { error: 'Messages can only be sent to active members.' },
        { status: 400 }
      );
    }

    const retried = await retryBroadcastDeliveries({
      broadcast: target,
      clients: store.clients,
      sendEmail: sendReminderEmail,
    });

    const { result } = await mutateClientStore(
      (latestStore) => {
        const list = latestStore.broadcasts ?? [];
        const nextList = list.map((b) => (b.id === id ? retried : b));
        return {
          nextStore: {
            ...latestStore,
            broadcasts: nextList,
          },
          result: retried,
        };
      },
      `Retry broadcast ${id}`
    );

    return NextResponse.json(
      { broadcast: result },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    logServerError('POST /api/broadcasts/[id]/retry', err);
    return NextResponse.json(
      { error: "Couldn't retry failed messages. Please try again." },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
