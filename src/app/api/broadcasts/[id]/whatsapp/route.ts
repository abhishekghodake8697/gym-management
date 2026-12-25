import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireOwnerApiSession } from '@/lib/auth/server-guard';
import { resolveWhatsAppBroadcastRecipient } from '@/lib/domain/broadcast-service';
import { logServerError } from '@/lib/server/error-log';
import { mutateClientStore } from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  clientId: z.string().trim().min(1),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireOwnerApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = bodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Choose a valid recipient.' },
        { status: 400 }
      );
    }

    let outcome: ReturnType<typeof resolveWhatsAppBroadcastRecipient> | null =
      null;
    let notFound = false;

    await mutateClientStore(
      (latestStore) => {
        const list = latestStore.broadcasts ?? [];
        const target = list.find((b) => b.id === id);
        if (!target) {
          notFound = true;
          return { nextStore: latestStore, result: null };
        }

        outcome = resolveWhatsAppBroadcastRecipient({
          broadcast: target,
          clientId: parsed.data.clientId,
          clients: latestStore.clients,
        });

        const nextList = list.map((b) =>
          b.id === id ? outcome!.updatedBroadcast : b
        );
        return {
          nextStore: {
            ...latestStore,
            broadcasts: nextList,
          },
          result: outcome,
        };
      },
      `Update WhatsApp broadcast delivery (${id})`
    );

    if (notFound || !outcome) {
      return NextResponse.json(
        { error: 'Message not found.' },
        { status: 404 }
      );
    }

    const resolved = outcome as ReturnType<
      typeof resolveWhatsAppBroadcastRecipient
    >;

    if (!resolved.eligible) {
      return NextResponse.json(
        {
          skipped: true,
          reason: resolved.skipReason || 'Membership is no longer active.',
          broadcast: resolved.updatedBroadcast,
        },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        whatsappUrl: resolved.whatsappUrl,
        broadcast: resolved.updatedBroadcast,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    logServerError('POST /api/broadcasts/[id]/whatsapp', err);
    return NextResponse.json(
      { error: "Couldn't open WhatsApp for this member. Please try again." },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
