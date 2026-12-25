import { getNowISTIso, getTodayIST } from '@/lib/dates/ist';
import {
  buildBroadcastEmailContent,
  buildBroadcastWhatsAppUrl,
  formatExclusionMessage,
  getBroadcastExclusionReason,
  partitionBroadcastAudience,
  summarizeBroadcastCounts,
} from '@/lib/domain/broadcast';
import { toWhatsAppDigits } from '@/lib/domain/phone';
import { getGymName } from '@/lib/domain/reminders';
import type {
  BroadcastAudience,
  BroadcastChannelStatus,
  BroadcastMessageType,
  BroadcastRecord,
  BroadcastRecipientRecord,
  ClientRecord,
} from '@/lib/domain/types';

export type EmailSenderFn = (params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}) => Promise<{ messageId: string }>;

export interface CreateBroadcastParams {
  audience: BroadcastAudience;
  messageType: BroadcastMessageType;
  channels: {
    whatsapp: boolean;
    email: boolean;
  };
  subject: string;
  message: string;
}

/**
 * Evaluates eligible active recipients on the server and dispatches email deliveries,
 * re-checking each recipient's active status, consent, and opt-out right before sending.
 */
export async function buildAndSendBroadcast(params: {
  clients: ClientRecord[];
  input: CreateBroadcastParams;
  sendEmail: EmailSenderFn;
  now?: Date;
  gymName?: string;
}): Promise<BroadcastRecord> {
  const now = params.now ?? new Date();
  const todayIST = getTodayIST(now);
  const nowIso = getNowISTIso(now);
  const gymName = params.gymName ?? getGymName();

  if (params.input.audience !== 'active_only') {
    throw new Error('Messages can only be sent to active members.');
  }

  const { eligible } = partitionBroadcastAudience(params.clients, todayIST);
  const clientById = new Map(params.clients.map((c) => [c.id, c]));

  const recipients: BroadcastRecipientRecord[] = [];

  for (const candidate of eligible) {
    // Re-check latest client record status right before sending
    const latest = clientById.get(candidate.id);
    const exclusion = latest
      ? getBroadcastExclusionReason(latest, todayIST)
      : 'no_plan';

    if (!latest || exclusion !== null) {
      recipients.push({
        clientId: candidate.id,
        fullName: candidate.fullName,
        phone: candidate.phone,
        email: candidate.email,
        emailStatus: params.input.channels.email ? 'skipped' : 'none',
        whatsappStatus: params.input.channels.whatsapp ? 'skipped' : 'none',
        skipReason: exclusion ? formatExclusionMessage(exclusion) : 'Not eligible',
        updatedAt: nowIso,
      });
      continue;
    }

    let emailStatus: BroadcastChannelStatus = params.input.channels.email
      ? 'pending'
      : 'none';
    let whatsappStatus: BroadcastChannelStatus = params.input.channels.whatsapp
      ? 'pending'
      : 'none';
    let skipReason: string | undefined;
    let errorNote: string | undefined;

    if (params.input.channels.email) {
      if (!latest.email || !latest.email.includes('@')) {
        emailStatus = 'skipped';
        skipReason = 'No email on file';
      } else {
        try {
          const emailPayload = buildBroadcastEmailContent(
            latest.fullName,
            params.input.subject,
            params.input.messageType,
            params.input.message,
            gymName
          );
          await params.sendEmail({
            to: latest.email,
            subject: emailPayload.subject,
            text: emailPayload.text,
            html: emailPayload.html,
          });
          emailStatus = 'delivered';
        } catch {
          emailStatus = 'failed';
          errorNote = 'Email could not be delivered';
        }
      }
    }

    if (params.input.channels.whatsapp) {
      const digits = toWhatsAppDigits(latest.phone);
      if (digits.length < 10) {
        whatsappStatus = 'skipped';
        skipReason = skipReason ?? 'No valid WhatsApp number';
      } else {
        whatsappStatus = 'pending';
      }
    }

    recipients.push({
      clientId: latest.id,
      fullName: latest.fullName,
      phone: latest.phone,
      email: latest.email,
      emailStatus,
      whatsappStatus,
      ...(skipReason ? { skipReason } : {}),
      ...(errorNote ? { errorNote } : {}),
      updatedAt: nowIso,
    });
  }

  return {
    id: `bc_${globalThis.crypto.randomUUID().slice(0, 8)}`,
    createdAt: nowIso,
    updatedAt: nowIso,
    audience: 'active_only',
    messageType: params.input.messageType,
    channels: params.input.channels,
    subject: params.input.subject.trim(),
    message: params.input.message.trim(),
    recipients,
    counts: summarizeBroadcastCounts(recipients),
  };
}

/**
 * Re-evaluates all failed/pending recipients in an existing broadcast against current
 * client records in Asia/Kolkata. Anyone who has expired, opted out, or lost consent
 * since the original send is skipped automatically.
 */
export async function retryBroadcastDeliveries(params: {
  broadcast: BroadcastRecord;
  clients: ClientRecord[];
  sendEmail: EmailSenderFn;
  now?: Date;
  gymName?: string;
}): Promise<BroadcastRecord> {
  const now = params.now ?? new Date();
  const todayIST = getTodayIST(now);
  const nowIso = getNowISTIso(now);
  const gymName = params.gymName ?? getGymName();
  const clientById = new Map(params.clients.map((c) => [c.id, c]));

  const updatedRecipients: BroadcastRecipientRecord[] = [];

  for (const rec of params.broadcast.recipients) {
    const needsEmailRetry = rec.emailStatus === 'failed';
    const hasPendingWhatsapp = rec.whatsappStatus === 'pending';

    if (!needsEmailRetry && !hasPendingWhatsapp) {
      updatedRecipients.push(rec);
      continue;
    }

    const latest = clientById.get(rec.clientId);
    const exclusion = latest
      ? getBroadcastExclusionReason(latest, todayIST)
      : 'no_plan';

    if (!latest || exclusion !== null) {
      updatedRecipients.push({
        ...rec,
        emailStatus: needsEmailRetry ? 'skipped' : rec.emailStatus,
        whatsappStatus: hasPendingWhatsapp ? 'skipped' : rec.whatsappStatus,
        skipReason: latest
          ? formatExclusionMessage(exclusion!)
          : 'Client removed',
        errorNote: undefined,
        updatedAt: nowIso,
      });
      continue;
    }

    let nextEmailStatus = rec.emailStatus;
    let nextErrorNote = rec.errorNote;
    let nextSkipReason = rec.skipReason;

    if (needsEmailRetry) {
      if (!latest.email || !latest.email.includes('@')) {
        nextEmailStatus = 'skipped';
        nextSkipReason = 'No email on file';
        nextErrorNote = undefined;
      } else {
        try {
          const emailPayload = buildBroadcastEmailContent(
            latest.fullName,
            params.broadcast.subject,
            params.broadcast.messageType,
            params.broadcast.message,
            gymName
          );
          await params.sendEmail({
            to: latest.email,
            subject: emailPayload.subject,
            text: emailPayload.text,
            html: emailPayload.html,
          });
          nextEmailStatus = 'delivered';
          nextErrorNote = undefined;
        } catch {
          nextEmailStatus = 'failed';
          nextErrorNote = 'Email could not be delivered';
        }
      }
    }

    updatedRecipients.push({
      ...rec,
      fullName: latest.fullName,
      phone: latest.phone,
      email: latest.email,
      emailStatus: nextEmailStatus,
      skipReason: nextSkipReason,
      errorNote: nextErrorNote,
      updatedAt: nowIso,
    });
  }

  return {
    ...params.broadcast,
    updatedAt: nowIso,
    recipients: updatedRecipients,
    counts: summarizeBroadcastCounts(updatedRecipients),
  };
}

/**
 * Re-validates an individual queued WhatsApp recipient on send.
 * Marks the recipient skipped if their membership expired or they opted out since queuing.
 */
export function resolveWhatsAppBroadcastRecipient(params: {
  broadcast: BroadcastRecord;
  clientId: string;
  clients: ClientRecord[];
  now?: Date;
  gymName?: string;
}): {
  eligible: boolean;
  skipReason?: string;
  whatsappUrl?: string;
  updatedBroadcast: BroadcastRecord;
} {
  const now = params.now ?? new Date();
  const todayIST = getTodayIST(now);
  const nowIso = getNowISTIso(now);
  const gymName = params.gymName ?? getGymName();

  const latestClient = params.clients.find((c) => c.id === params.clientId);
  const exclusion = latestClient
    ? getBroadcastExclusionReason(latestClient, todayIST)
    : 'no_plan';

  if (!latestClient || exclusion !== null) {
    const reasonText = latestClient
      ? formatExclusionMessage(exclusion!)
      : 'Client removed';

    const nextRecipients = params.broadcast.recipients.map((rec) =>
      rec.clientId === params.clientId
        ? {
            ...rec,
            whatsappStatus: 'skipped' as const,
            skipReason: reasonText,
            updatedAt: nowIso,
          }
        : rec
    );

    return {
      eligible: false,
      skipReason: reasonText,
      updatedBroadcast: {
        ...params.broadcast,
        updatedAt: nowIso,
        recipients: nextRecipients,
        counts: summarizeBroadcastCounts(nextRecipients),
      },
    };
  }

  const whatsappUrl = buildBroadcastWhatsAppUrl(
    latestClient.phone,
    latestClient.fullName,
    params.broadcast.messageType,
    params.broadcast.message,
    gymName
  );

  const nextRecipients = params.broadcast.recipients.map((rec) =>
    rec.clientId === params.clientId
      ? {
          ...rec,
          fullName: latestClient.fullName,
          phone: latestClient.phone,
          whatsappStatus: 'delivered' as const,
          updatedAt: nowIso,
        }
      : rec
  );

  return {
    eligible: true,
    whatsappUrl,
    updatedBroadcast: {
      ...params.broadcast,
      updatedAt: nowIso,
      recipients: nextRecipients,
      counts: summarizeBroadcastCounts(nextRecipients),
    },
  };
}
