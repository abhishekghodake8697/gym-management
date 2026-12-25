import { formatDisplayDate, formatINR, getMembershipStatus, getTodayIST } from '@/lib/dates/ist';
import { toWhatsAppDigits } from '@/lib/domain/phone';
import type { ClientRecord } from '@/lib/domain/types';

export function getGymName(): string {
  return process.env.GYM_NAME?.trim() || 'Tungsten Fitness';
}

export function buildWhatsAppReminderMessage(
  client: ClientRecord,
  gymName: string = getGymName(),
  todayIST: string = getTodayIST()
): string {
  const status = getMembershipStatus(client.endDate, todayIST);
  const formattedEndDate = formatDisplayDate(client.endDate);

  if (status.status === 'expired') {
    return [
      `Hi ${client.fullName},`,
      `This is a reminder from ${gymName} regarding your ${client.plan} membership (ID: ${client.id}).`,
      `Your membership expired on ${formattedEndDate} (${status.daysOverdue} ${status.daysOverdue === 1 ? 'day' : 'days'} ago).`,
      `Please visit the front desk to renew and continue your workouts without interruption.`,
    ].join('\n');
  }

  const daysText =
    status.daysRemaining === 0
      ? 'expires today'
      : `${status.daysRemaining} ${status.daysRemaining === 1 ? 'day' : 'days'} left`;

  return [
    `Hi ${client.fullName},`,
    `Reminder from ${gymName}: your ${client.plan} membership (ID: ${client.id}) ends on ${formattedEndDate} (${daysText}).`,
    `Renew at the desk before ${formattedEndDate} to extend seamlessly from your current end date.`,
  ].join('\n');
}

export function buildWhatsAppReminderUrl(
  client: ClientRecord,
  gymName: string = getGymName(),
  todayIST: string = getTodayIST()
): string {
  const digits = toWhatsAppDigits(client.phone);
  const message = buildWhatsAppReminderMessage(client, gymName, todayIST);
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildReminderEmailContent(
  client: ClientRecord,
  gymName: string = getGymName(),
  todayIST: string = getTodayIST()
): { subject: string; text: string; html: string } {
  const status = getMembershipStatus(client.endDate, todayIST);
  const formattedEnd = formatDisplayDate(client.endDate);

  const urgencyPhrase =
    status.status === 'expired'
      ? `expired on ${formattedEnd} (${status.daysOverdue} ${status.daysOverdue === 1 ? 'day' : 'days'} ago)`
      : status.daysRemaining === 0
      ? `expires today (${formattedEnd})`
      : `is ending on ${formattedEnd} (${status.daysRemaining} ${status.daysRemaining === 1 ? 'day' : 'days'} left)`;

  const subject =
    status.status === 'expired'
      ? `${gymName}: Membership Expired (${client.id}) – Renew Today`
      : `${gymName}: Membership Renewal Reminder (${status.daysRemaining} days left)`;

  const balanceLine =
    client.balanceDue > 0
      ? `\nOutstanding balance: ${formatINR(client.balanceDue)}`
      : '';

  const text = [
    `Hello ${client.fullName},`,
    '',
    `Your ${client.plan} membership (Member ID: ${client.id}) at ${gymName} ${urgencyPhrase}.`,
    balanceLine,
    '',
    status.status === 'expired'
      ? 'Visit the gym reception desk whenever you are ready to renew and restart your membership from today.'
      : `Renew at the reception desk on or before ${formattedEnd} to extend your membership seamlessly from your current end date.`,
    '',
    `Regards,`,
    `${gymName} Floor Management`,
  ]
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n');

  const safeName = escapeHtml(client.fullName);
  const safeGym = escapeHtml(gymName);
  const safePlan = escapeHtml(client.plan);
  const safeId = escapeHtml(client.id);
  const safeEnd = escapeHtml(formattedEnd);
  const safeUrgency = escapeHtml(urgencyPhrase);
  const safeBalance =
    client.balanceDue > 0
      ? `<p style="margin: 12px 0; color: #fbbf24;"><strong>Outstanding balance:</strong> ${escapeHtml(formatINR(client.balanceDue))}</p>`
      : '';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #0b0f1a; color: #e2e8f0; padding: 28px; border-radius: 12px; max-width: 560px; margin: 0 auto;">
      <div style="border: 1px solid rgba(255,255,255,0.12); background-color: #13192b; border-radius: 12px; padding: 24px;">
        <h2 style="margin: 0 0 8px; color: #7aead1; font-size: 20px;">${safeGym}</h2>
        <p style="margin: 0 0 18px; color: #94a3b8; font-size: 13px;">Membership Renewal Notice · ${safeId}</p>
        <p style="margin: 0 0 14px; font-size: 15px; line-height: 1.6;">Hello <strong>${safeName}</strong>,</p>
        <p style="margin: 0 0 14px; font-size: 15px; line-height: 1.6;">
          Your <strong>${safePlan}</strong> membership ${safeUrgency}.
        </p>
        <div style="background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 8px; padding: 12px 16px; margin: 16px 0;">
          <div style="font-size: 13px; color: #94a3b8;">Plan: <strong style="color: #f8fafc;">${safePlan}</strong></div>
          <div style="font-size: 13px; color: #94a3b8; margin-top: 4px;">End Date: <strong style="color: #f8fafc;">${safeEnd}</strong></div>
        </div>
        ${safeBalance}
        <p style="margin: 16px 0 0; font-size: 14px; line-height: 1.6; color: #cbd5e1;">
          ${
            status.status === 'expired'
              ? 'Please drop by the gym floor desk to renew your plan.'
              : `Renew on or before ${safeEnd} to extend directly from your current end date.`
          }
        </p>
        <p style="margin: 20px 0 0; font-size: 13px; color: #94a3b8;">— ${safeGym} Team</p>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}
