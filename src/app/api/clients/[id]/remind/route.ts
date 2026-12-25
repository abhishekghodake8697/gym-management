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
import { EmailConfigError, sendReminderEmail } from '@/lib/email/mailer';
import {
  mutateClientStore,
  readClientStore,
  StorageConfigError,
  StorageOperationError,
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
        { error: 'Invalid reminder channel. Use WhatsApp or Email.' },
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
          { error: `Client ${id} was not found.` },
          { status: 404 }
        );
      }

      if (!target.email || !target.email.includes('@')) {
        return NextResponse.json(
          {
            error: `${target.fullName} does not have an email address on file. Add one via Edit or use WhatsApp.`,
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

      return NextResponse.json({
        ok: true,
        client: enrichClient(result, todayIST),
      });
    }

    // WhatsApp channel: record timestamp in GitHub and return wa.me URL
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
    return NextResponse.json({
      ok: true,
      client: enrichClient(result, todayIST),
      whatsappUrl,
    });
  } catch (err) {
    if (err instanceof EmailConfigError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof DomainError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    if (err instanceof StorageConfigError) {
      return NextResponse.json({ error: err.message }, { status: 500 });
    }
    if (err instanceof StorageOperationError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    const message =
      err instanceof Error
        ? `Failed to process reminder: ${err.message}`
        : 'Failed to process reminder.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
