import {
  diffCalendarDays,
  getTodayIST,
  isValidDateString,
} from '@/lib/dates/ist';
import { PLAN_OPTIONS } from '@/lib/domain/constants';
import { toWhatsAppDigits } from '@/lib/domain/phone';
import { getGymName } from '@/lib/domain/reminders';
import type {
  BroadcastCounts,
  BroadcastMessageType,
  BroadcastRecipientRecord,
  ClientRecord,
} from '@/lib/domain/types';

export type BroadcastExclusionReason =
  | 'no_plan'
  | 'upcoming'
  | 'expired'
  | 'no_consent'
  | 'opted_out';

const VALID_PLAN_SET = new Set<string>(PLAN_OPTIONS);

/**
 * Active for broadcasts means:
 *   - Client has a valid plan, startDate, and endDate
 *   - plan start date <= today <= expiry date in Asia/Kolkata
 * Excludes expired, upcoming, and no-plan clients.
 */
export function isClientActiveOnDate(
  client: Pick<ClientRecord, 'plan' | 'startDate' | 'endDate'>,
  todayIST: string = getTodayIST()
): boolean {
  if (!client.plan || !VALID_PLAN_SET.has(client.plan)) {
    return false;
  }
  if (!isValidDateString(client.startDate) || !isValidDateString(client.endDate)) {
    return false;
  }
  if (diffCalendarDays(client.startDate, client.endDate) < 0) {
    return false;
  }

  const startedAlready = diffCalendarDays(client.startDate, todayIST) >= 0;
  const notExpiredYet = diffCalendarDays(todayIST, client.endDate) >= 0;
  return startedAlready && notExpiredYet;
}

export function getBroadcastExclusionReason(
  client: Pick<
    ClientRecord,
    'plan' | 'startDate' | 'endDate' | 'consentGiven' | 'optedOut'
  >,
  todayIST: string = getTodayIST()
): BroadcastExclusionReason | null {
  if (
    !client.plan ||
    !VALID_PLAN_SET.has(client.plan) ||
    !isValidDateString(client.startDate) ||
    !isValidDateString(client.endDate) ||
    diffCalendarDays(client.startDate, client.endDate) < 0
  ) {
    return 'no_plan';
  }

  if (diffCalendarDays(client.startDate, todayIST) < 0) {
    return 'upcoming';
  }

  if (diffCalendarDays(todayIST, client.endDate) < 0) {
    return 'expired';
  }

  if (client.consentGiven !== true) {
    return 'no_consent';
  }

  if (client.optedOut === true) {
    return 'opted_out';
  }

  return null;
}

export function isBroadcastEligible(
  client: Pick<
    ClientRecord,
    'plan' | 'startDate' | 'endDate' | 'consentGiven' | 'optedOut'
  >,
  todayIST: string = getTodayIST()
): boolean {
  return getBroadcastExclusionReason(client, todayIST) === null;
}

export function formatExclusionMessage(reason: BroadcastExclusionReason): string {
  switch (reason) {
    case 'expired':
      return 'Membership expired';
    case 'upcoming':
      return 'Upcoming membership';
    case 'no_plan':
      return 'No active plan';
    case 'no_consent':
      return 'No message consent';
    case 'opted_out':
      return 'Opted out';
  }
}

export function partitionBroadcastAudience(
  clients: ClientRecord[],
  todayIST: string = getTodayIST()
): {
  eligible: ClientRecord[];
  excludedCount: number;
  countsByReason: Record<BroadcastExclusionReason, number>;
} {
  const eligible: ClientRecord[] = [];
  const countsByReason: Record<BroadcastExclusionReason, number> = {
    no_plan: 0,
    upcoming: 0,
    expired: 0,
    no_consent: 0,
    opted_out: 0,
  };

  for (const client of clients) {
    const reason = getBroadcastExclusionReason(client, todayIST);
    if (reason === null) {
      eligible.push(client);
    } else {
      countsByReason[reason] += 1;
    }
  }

  return {
    eligible,
    excludedCount: clients.length - eligible.length,
    countsByReason,
  };
}

export function buildBroadcastWhatsAppMessage(
  clientName: string,
  messageType: BroadcastMessageType,
  message: string,
  gymName: string = getGymName()
): string {
  const cleanName = clientName.trim() || 'Member';
  const cleanBody = message.trim();
  if (messageType === 'holiday') {
    return `Hi ${cleanName}, notice from ${gymName}: ${cleanBody}`;
  }
  return `Hi ${cleanName}, an update from ${gymName}: ${cleanBody}`;
}

export function buildBroadcastWhatsAppUrl(
  phone: string,
  clientName: string,
  messageType: BroadcastMessageType,
  message: string,
  gymName: string = getGymName()
): string {
  const digits = toWhatsAppDigits(phone);
  const text = buildBroadcastWhatsAppMessage(
    clientName,
    messageType,
    message,
    gymName
  );
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildBroadcastEmailContent(
  clientName: string,
  subject: string,
  messageType: BroadcastMessageType,
  message: string,
  gymName: string = getGymName()
): { subject: string; text: string; html: string } {
  const cleanName = clientName.trim() || 'Member';
  const cleanSubject =
    subject.trim() ||
    (messageType === 'holiday'
      ? `Closure notice from ${gymName}`
      : `An update from ${gymName}`);
  const cleanBody = message.trim();

  const text = [
    `Hello ${cleanName},`,
    '',
    cleanBody,
    '',
    `Regards,`,
    `${gymName}`,
  ].join('\n');

  const label =
    messageType === 'holiday' ? 'Closure & Holiday Notice' : 'Member Update';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #0b0f1a; color: #e2e8f0; padding: 28px; border-radius: 12px; max-width: 560px; margin: 0 auto;">
      <div style="border: 1px solid rgba(255,255,255,0.12); background-color: #13192b; border-radius: 12px; padding: 24px;">
        <h2 style="margin: 0 0 6px; color: #7aead1; font-size: 20px;">${escapeHtml(gymName)}</h2>
        <p style="margin: 0 0 18px; color: #94a3b8; font-size: 13px;">${escapeHtml(label)}</p>
        <p style="margin: 0 0 14px; font-size: 15px; line-height: 1.6;">Hello <strong>${escapeHtml(cleanName)}</strong>,</p>
        <p style="margin: 0 0 18px; font-size: 15px; line-height: 1.65; color: #f1f5f9;">${escapeHtml(cleanBody).replace(/\n/g, '<br/>')}</p>
        <p style="margin: 18px 0 0; font-size: 13px; color: #94a3b8;">— ${escapeHtml(gymName)} Team</p>
      </div>
    </div>
  `.trim();

  return { subject: cleanSubject, text, html };
}

export function summarizeBroadcastCounts(
  recipients: readonly BroadcastRecipientRecord[]
): BroadcastCounts {
  let delivered = 0;
  let failed = 0;
  let skipped = 0;
  let pending = 0;

  for (const r of recipients) {
    const statuses = [r.emailStatus, r.whatsappStatus].filter(
      (s) => s !== 'none'
    );
    if (statuses.length === 0 || statuses.every((s) => s === 'skipped')) {
      skipped += 1;
      continue;
    }
    if (statuses.some((s) => s === 'failed')) {
      failed += 1;
      continue;
    }
    if (statuses.some((s) => s === 'pending')) {
      pending += 1;
      continue;
    }
    if (statuses.some((s) => s === 'delivered')) {
      delivered += 1;
      continue;
    }
    skipped += 1;
  }

  return {
    targeted: recipients.length,
    sent: delivered + failed,
    delivered,
    failed,
    skipped,
    pending,
  };
}
