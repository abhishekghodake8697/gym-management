import { NextRequest, NextResponse } from 'next/server';
import { requireApiSession } from '@/lib/auth/server-guard';
import { getTodayIST } from '@/lib/dates/ist';
import {
  DomainError,
  enrichClient,
  recordClientReminder,
} from '@/lib/domain/clients-service';
import {
  buildReminderEmailContent,
  buildWhatsAppReminderUrl,
} from '@/lib/domain/reminders';
import { remindClientSchema } from '@/lib/domain/schemas';
import { sendReminderEmail } from '@/lib/email/mailer';
import { logServerError } from '@/lib/server/error-log';
import {
  mutateClientStore,
  readClientStore,
} from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = remindClientSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Choose WhatsApp or Email for the reminder.' },
        { status: 400 }
      );
    }

    const todayIST = getTodayIST();
    const { channel } = parsed.data;

    if (channel === 'Email') {
      const { store } = await readClientStore();
      const target = store.clients.find((c) => c.id === id);
      if (!target) {
        return NextResponse.json(
          { error: 'Client not found.' },
          { status: 404 }
        );
      }

      if (!target.email || !target.email.includes('@')) {
        return NextResponse.json(
          {
            error:
              'This client does not have an email address on file. Add one or use WhatsApp.',
          },
          { status: 400 }
        );
      }

      const emailContent = buildReminderEmailContent(target);
      await sendReminderEmail({
        to: target.email,
        subject: emailContent.subject,
        text: emailContent.text,
        html: emailContent.html,
      });

      const { result } = await mutateClientStore(
        (latestStore) => {
          const recorded = recordClientReminder(latestStore, id, 'Email');
          return {
            nextStore: recorded.nextStore,
            result: recorded.client,
          };
        },
        `Record Email reminder for ${id}`
      );

      return NextResponse.json(
        { ok: true, client: enrichClient(result, todayIST) },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const { result } = await mutateClientStore(
      (store) => {
        const recorded = recordClientReminder(store, id, 'WhatsApp');
        return {
          nextStore: recorded.nextStore,
          result: recorded.client,
        };
      },
      `Record WhatsApp reminder for ${id}`
    );

    const whatsappUrl = buildWhatsAppReminderUrl(result);
    return NextResponse.json(
      { ok: true, client: enrichClient(result, todayIST), whatsappUrl },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    logServerError('POST /api/clients/[id]/remind', err);
    return NextResponse.json(
      { error: "Couldn't send the reminder. Please try again." },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
