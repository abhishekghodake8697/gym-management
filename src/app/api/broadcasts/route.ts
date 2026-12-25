import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerApiSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import { partitionBroadcastAudience } from '@/lib/domain/broadcast';
import { buildAndSendBroadcast } from '@/lib/domain/broadcast-service';
import {
  broadcastCreateSchema,
  extractZodFieldErrors,
} from '@/lib/domain/schemas';
import { sendReminderEmail } from '@/lib/email/mailer';
import { logServerError } from '@/lib/server/error-log';
import {
  mutateClientStore,
  readClientStore,
} from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

const MAX_STORED_BROADCASTS = 50;

export async function GET() {
  const auth = await requireOwnerApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { store } = await readClientStore();
    const todayIST = getTodayIST();
    const { eligible, countsByReason } = partitionBroadcastAudience(
      store.clients,
      todayIST
    );

    return NextResponse.json(
      {
        eligibleCount: eligible.length,
        totalClients: store.clients.length,
        excludedCounts: countsByReason,
        broadcasts: store.broadcasts ?? [],
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    logServerError('GET /api/broadcasts', err);
    return NextResponse.json(
      { error: "Couldn't load message history. Please try again." },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireOwnerApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const rawBody = (await request.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;

    // Enforce active-only audience strictly on the server
    const normalizedBody = rawBody
      ? {
          ...rawBody,
          audience: rawBody.audience ?? 'active_only',
        }
      : null;

    const parsed = broadcastCreateSchema.safeParse(normalizedBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Please check your message details.',
          fieldErrors: extractZodFieldErrors(parsed.error.issues),
        },
        { status: 400 }
      );
    }

    const { store } = await readClientStore();
    const todayIST = getTodayIST();
    const { eligible } = partitionBroadcastAudience(store.clients, todayIST);

    if (eligible.length === 0) {
      return NextResponse.json(
        {
          error:
            'There are no active members eligible to receive messages right now.',
        },
        { status: 400 }
      );
    }

    const broadcast = await buildAndSendBroadcast({
      clients: store.clients,
      input: parsed.data,
      sendEmail: sendReminderEmail,
    });

    const { result } = await mutateClientStore(
      (latestStore) => {
        const currentBroadcasts = latestStore.broadcasts ?? [];
        const nextBroadcasts = [broadcast, ...currentBroadcasts].slice(
          0,
          MAX_STORED_BROADCASTS
        );
        return {
          nextStore: {
            ...latestStore,
            broadcasts: nextBroadcasts,
          },
          result: broadcast,
        };
      },
      `Record broadcast (${parsed.data.messageType})`
    );

    const latestPartition = partitionBroadcastAudience(
      store.clients,
      getTodayIST()
    );

    return NextResponse.json(
      {
        broadcast: result,
        eligibleCount: latestPartition.eligible.length,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    logServerError('POST /api/broadcasts', err);
    return NextResponse.json(
      { error: "Couldn't send the message. Please try again." },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
