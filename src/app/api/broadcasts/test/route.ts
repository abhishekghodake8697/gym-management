import { NextRequest, NextResponse } from 'next/server';
import { requireOwnerApiSession } from '@/lib/auth/server-guard';
import {
  buildBroadcastEmailContent,
  buildBroadcastWhatsAppUrl,
} from '@/lib/domain/broadcast';
import {
  broadcastTestSchema,
  extractZodFieldErrors,
} from '@/lib/domain/schemas';
import { getConfiguredTestEmail, sendReminderEmail } from '@/lib/email/mailer';
import { logServerError } from '@/lib/server/error-log';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const auth = await requireOwnerApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = broadcastTestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Please check your test message details.',
          fieldErrors: extractZodFieldErrors(parsed.error.issues),
        },
        { status: 400 }
      );
    }

    const { messageType, channels, subject, message, testEmail, testPhone } =
      parsed.data;

    let emailSentTo: string | null = null;
    if (channels.email) {
      const targetEmail = testEmail?.trim() || getConfiguredTestEmail();
      if (!targetEmail) {
        return NextResponse.json(
          { error: 'Enter your email address to receive a test email.' },
          { status: 400 }
        );
      }

      const content = buildBroadcastEmailContent(
        'Manager',
        `[TEST] ${subject}`,
        messageType,
        message
      );
      await sendReminderEmail({
        to: targetEmail,
        subject: content.subject,
        text: content.text,
        html: content.html,
      });
      emailSentTo = targetEmail;
    }

    const whatsappUrl =
      channels.whatsapp && testPhone && testPhone.trim()
        ? buildBroadcastWhatsAppUrl(
            testPhone,
            'Manager',
            messageType,
            message
          )
        : null;

    return NextResponse.json(
      { ok: true, emailSentTo, whatsappUrl },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    logServerError('POST /api/broadcasts/test', err);
    return NextResponse.json(
      { error: "Couldn't send the test message. Please try again." },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
