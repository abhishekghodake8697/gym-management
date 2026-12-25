import { describe, expect, it, vi } from 'vitest';
import {
  getBroadcastExclusionReason,
  isBroadcastEligible,
  isClientActiveOnDate,
  partitionBroadcastAudience,
} from '@/lib/domain/broadcast';
import {
  buildAndSendBroadcast,
  resolveWhatsAppBroadcastRecipient,
  retryBroadcastDeliveries,
} from '@/lib/domain/broadcast-service';
import { broadcastCreateSchema } from '@/lib/domain/schemas';
import type { ClientRecord, MembershipPlan } from '@/lib/domain/types';

function makeClient(overrides: Partial<ClientRecord> = {}): ClientRecord {
  return {
    id: 'GM-001',
    fullName: 'Priya Nair',
    phone: '+919820145110',
    email: 'priya@example.com',
    gender: 'Female',
    dateOfBirth: '1995-04-12',
    address: 'Mumbai',
    emergencyContact: '',
    joinDate: '2026-12-01',
    plan: 'Monthly',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    fee: 1800,
    amountPaid: 1800,
    balanceDue: 0,
    paymentMode: 'UPI',
    notes: '',
    consentGiven: true,
    consentGivenAt: '2026-12-01T09:00:00+05:30',
    optedOut: false,
    renewalHistory: [],
    paymentHistory: [],
    lastRemindedOn: null,
    lastReminderChannel: null,
    createdAt: '2026-12-01T09:00:00+05:30',
    updatedAt: '2026-12-01T09:00:00+05:30',
    ...overrides,
  };
}

describe('Broadcast Audience Rules (Active Members Only)', () => {
  const todayIST = '2026-12-25';

  it('includes members whose plan expires today (startDate <= today <= endDate)', () => {
    const expiresToday = makeClient({
      id: 'GM-TODAY',
      startDate: '2026-11-26',
      endDate: '2026-12-25',
    });

    expect(isClientActiveOnDate(expiresToday, todayIST)).toBe(true);
    expect(isBroadcastEligible(expiresToday, todayIST)).toBe(true);
  });

  it('excludes members whose plan expired yesterday', () => {
    const expiredYesterday = makeClient({
      id: 'GM-YESTERDAY',
      startDate: '2026-11-25',
      endDate: '2026-12-24',
    });

    expect(isClientActiveOnDate(expiredYesterday, todayIST)).toBe(false);
    expect(isBroadcastEligible(expiredYesterday, todayIST)).toBe(false);
    expect(getBroadcastExclusionReason(expiredYesterday, todayIST)).toBe(
      'expired'
    );
  });

  it('excludes upcoming members whose plan starts tomorrow', () => {
    const startsTomorrow = makeClient({
      id: 'GM-TOMORROW',
      startDate: '2026-12-26',
      endDate: '2027-01-25',
    });

    expect(isClientActiveOnDate(startsTomorrow, todayIST)).toBe(false);
    expect(isBroadcastEligible(startsTomorrow, todayIST)).toBe(false);
    expect(getBroadcastExclusionReason(startsTomorrow, todayIST)).toBe(
      'upcoming'
    );
  });

  it('includes members starting today and excludes no-plan, no-consent, and opted-out clients', () => {
    const startsToday = makeClient({
      id: 'GM-START-TODAY',
      startDate: '2026-12-25',
      endDate: '2027-01-24',
    });
    const noPlan = makeClient({
      id: 'GM-NO-PLAN',
      plan: '' as MembershipPlan,
      startDate: '',
      endDate: '',
    });
    const noConsent = makeClient({
      id: 'GM-NO-CONSENT',
      consentGiven: false,
    });
    const optedOut = makeClient({
      id: 'GM-OPT-OUT',
      optedOut: true,
    });

    const partition = partitionBroadcastAudience(
      [startsToday, noPlan, noConsent, optedOut],
      todayIST
    );

    expect(partition.eligible.map((c) => c.id)).toEqual(['GM-START-TODAY']);
    expect(partition.excludedCount).toBe(3);
    expect(partition.countsByReason).toEqual({
      no_plan: 1,
      upcoming: 0,
      expired: 0,
      no_consent: 1,
      opted_out: 1,
    });
  });

  it('enforces active_only audience in the server Zod schema and rejects All clients', () => {
    const rejected = broadcastCreateSchema.safeParse({
      audience: 'all',
      messageType: 'holiday',
      channels: { whatsapp: true, email: true },
      subject: 'Gym closed tomorrow',
      message: 'Closed for public holiday.',
    });
    expect(rejected.success).toBe(false);

    const acceptedCustom = broadcastCreateSchema.safeParse({
      audience: 'active_only',
      messageType: 'custom',
      channels: { whatsapp: true, email: true },
      subject: 'Batch update',
      message: 'New morning batch starts Monday.',
    });
    expect(acceptedCustom.success).toBe(true);

    const acceptedHoliday = broadcastCreateSchema.safeParse({
      audience: 'active_only',
      messageType: 'holiday',
      channels: { whatsapp: false, email: true },
      subject: 'Holiday notice',
      message: 'Closed on 26 Jan.',
    });
    expect(acceptedHoliday.success).toBe(true);
  });

  it('sends only to active members and skips anyone who expired before retry or WhatsApp dispatch', async () => {
    const expiresDec25 = makeClient({
      id: 'GM-EXPIRING',
      fullName: 'Priya Nair',
      email: 'priya@example.com',
      startDate: '2026-11-26',
      endDate: '2026-12-25',
    });
    const activeLonger = makeClient({
      id: 'GM-ACTIVE',
      fullName: 'Rahul Shah',
      email: 'rahul@example.com',
      startDate: '2026-12-01',
      endDate: '2027-01-15',
    });
    const expiredAlready = makeClient({
      id: 'GM-ALREADY-EXP',
      fullName: 'Imran Khan',
      email: 'imran@example.com',
      startDate: '2026-11-01',
      endDate: '2026-12-20',
    });
    const startsTomorrow = makeClient({
      id: 'GM-UPCOMING',
      fullName: 'Future Member',
      email: 'future@example.com',
      startDate: '2026-12-26',
      endDate: '2027-01-25',
    });

    const clients = [expiresDec25, activeLonger, expiredAlready, startsTomorrow];

    // Send on 2026-12-25 IST: both email deliveries fail temporarily
    const failingSend = vi.fn().mockRejectedValue(new Error('Temp failure'));
    const broadcast = await buildAndSendBroadcast({
      clients,
      input: {
        audience: 'active_only',
        messageType: 'holiday',
        channels: { whatsapp: true, email: true },
        subject: 'Holiday notice',
        message: 'Closed tomorrow for maintenance.',
      },
      sendEmail: failingSend,
      now: new Date('2026-12-25T18:00:00+05:30'),
      gymName: 'Tungsten Fitness',
    });

    expect(broadcast.recipients.map((r) => r.clientId)).toEqual([
      'GM-EXPIRING',
      'GM-ACTIVE',
    ]);
    expect(failingSend).toHaveBeenCalledTimes(2);
    expect(broadcast.counts.failed).toBe(2);

    // Retry the next day (2026-12-26 IST): GM-EXPIRING has now expired!
    const retrySend = vi.fn().mockResolvedValue({ messageId: 'ok' });
    const retried = await retryBroadcastDeliveries({
      broadcast,
      clients,
      sendEmail: retrySend,
      now: new Date('2026-12-26T09:00:00+05:30'),
      gymName: 'Tungsten Fitness',
    });

    // Only GM-ACTIVE should be emailed on retry; GM-EXPIRING must be skipped
    expect(retrySend).toHaveBeenCalledTimes(1);
    expect(retrySend.mock.calls[0][0].to).toBe('rahul@example.com');

    const priyaAfterRetry = retried.recipients.find(
      (r) => r.clientId === 'GM-EXPIRING'
    );
    expect(priyaAfterRetry?.emailStatus).toBe('skipped');
    expect(priyaAfterRetry?.whatsappStatus).toBe('skipped');
    expect(priyaAfterRetry?.skipReason).toBe('Membership expired');

    // Also verify direct WhatsApp dispatch re-checks active status
    const waBlocked = resolveWhatsAppBroadcastRecipient({
      broadcast,
      clientId: 'GM-EXPIRING',
      clients,
      now: new Date('2026-12-26T09:00:00+05:30'),
      gymName: 'Tungsten Fitness',
    });
    expect(waBlocked.eligible).toBe(false);
    expect(waBlocked.skipReason).toBe('Membership expired');
    expect(waBlocked.whatsappUrl).toBeUndefined();
  });
});
