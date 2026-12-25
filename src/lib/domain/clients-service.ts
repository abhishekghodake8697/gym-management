import crypto from 'node:crypto';
import {
  calculatePlanEndDate,
  calculateRenewalDates,
  getMembershipStatus,
  getNowISTIso,
  getTodayIST,
} from '@/lib/dates/ist';
import { normalizeIndianPhone } from '@/lib/domain/phone';
import type {
  ClientDataStore,
  ClientRecord,
  ClientWithStatus,
  DashboardSummary,
  Gender,
  MembershipPlan,
  PaymentMode,
  ReminderChannel,
} from '@/lib/domain/types';

export class DomainError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode: number = 400) {
    super(message);
    this.name = 'DomainError';
    this.statusCode = statusCode;
  }
}

export function enrichClient(
  client: ClientRecord,
  todayIST: string = getTodayIST()
): ClientWithStatus {
  const info = getMembershipStatus(client.endDate, todayIST);
  return {
    ...client,
    status: info.status,
    daysRemaining: info.daysRemaining,
    daysOverdue: info.daysOverdue,
    isActive: info.isActive,
  };
}

export function enrichClients(
  clients: ClientRecord[],
  todayIST: string = getTodayIST()
): ClientWithStatus[] {
  return clients.map((client) => enrichClient(client, todayIST));
}

export function generateNextMemberId(store: ClientDataStore): {
  memberId: string;
  nextSequence: number;
} {
  const existingIds = new Set(store.clients.map((c) => c.id.toUpperCase()));
  let seq = Math.max(1, store.nextSequence);

  while (existingIds.has(`GM-${String(seq).padStart(3, '0')}`)) {
    seq += 1;
  }

  return {
    memberId: `GM-${String(seq).padStart(3, '0')}`,
    nextSequence: seq + 1,
  };
}

export function findClientsByPhone(
  clients: ClientRecord[],
  phoneInput: string,
  excludeClientId?: string
): ClientRecord[] {
  const normalized = normalizeIndianPhone(phoneInput);
  if (!normalized) return [];

  return clients.filter((client) => {
    if (excludeClientId && client.id === excludeClientId) return false;
    return normalizeIndianPhone(client.phone) === normalized;
  });
}

export interface CreateClientInput {
  fullName: string;
  phone: string;
  email: string;
  gender: Gender;
  dateOfBirth: string;
  address: string;
  emergencyContact: string;
  joinDate: string;
  plan: MembershipPlan;
  startDate: string;
  endDate: string;
  fee: number;
  amountPaid: number;
  paymentMode: PaymentMode;
  notes: string;
  consentGiven: boolean;
  optedOut?: boolean;
}

export function buildNewClientRecord(
  store: ClientDataStore,
  input: CreateClientInput,
  now: Date = new Date()
): { nextStore: ClientDataStore; client: ClientRecord } {
  const normalizedPhone = normalizeIndianPhone(input.phone);
  if (!normalizedPhone) {
    throw new DomainError(
      'Enter a valid 10-digit Indian phone number (+91).',
      400
    );
  }

  if (!input.consentGiven) {
    throw new DomainError(
      'Client consent is required for data storage and renewal reminders.',
      400
    );
  }

  const fee = Math.round(input.fee);
  const amountPaid = Math.round(input.amountPaid);
  if (amountPaid > fee) {
    throw new DomainError(
      'Amount paid cannot exceed the membership fee.',
      400
    );
  }
  const balanceDue = Math.max(0, fee - amountPaid);

  const endDate =
    input.endDate ||
    calculatePlanEndDate(input.startDate, input.plan);

  if (endDate < input.startDate) {
    throw new DomainError(
      'End date cannot be earlier than start date.',
      400
    );
  }

  const { memberId, nextSequence } = generateNextMemberId(store);
  const nowIso = getNowISTIso(now);

  const renewalEntry = {
    id: `ren_${crypto.randomUUID().slice(0, 8)}`,
    type: 'Joined' as const,
    date: input.joinDate,
    plan: input.plan,
    startDate: input.startDate,
    endDate,
    fee,
    amountPaid,
    balanceDue,
    paymentMode: input.paymentMode,
    notes: input.notes || undefined,
    createdAt: nowIso,
  };

  const paymentHistory =
    amountPaid > 0
      ? [
          {
            id: `pay_${crypto.randomUUID().slice(0, 8)}`,
            date: input.joinDate,
            amount: amountPaid,
            paymentMode: input.paymentMode,
            purpose: 'Initial registration' as const,
            notes: input.notes || undefined,
            createdAt: nowIso,
          },
        ]
      : [];

  const client: ClientRecord = {
    id: memberId,
    fullName: input.fullName.trim(),
    phone: normalizedPhone,
    email: input.email.trim(),
    gender: input.gender,
    dateOfBirth: input.dateOfBirth.trim(),
    address: input.address.trim(),
    emergencyContact: input.emergencyContact.trim(),
    joinDate: input.joinDate,
    plan: input.plan,
    startDate: input.startDate,
    endDate,
    fee,
    amountPaid,
    balanceDue,
    paymentMode: input.paymentMode,
    notes: input.notes.trim(),
    consentGiven: true,
    consentGivenAt: nowIso,
    optedOut: Boolean(input.optedOut),
    renewalHistory: [renewalEntry],
    paymentHistory,
    lastRemindedOn: null,
    lastReminderChannel: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    nextStore: {
      ...store,
      nextSequence,
      clients: [...store.clients, client],
    },
    client,
  };
}

export interface UpdateClientInput {
  fullName: string;
  phone: string;
  email: string;
  gender: Gender;
  dateOfBirth: string;
  address: string;
  emergencyContact: string;
  joinDate: string;
  plan: MembershipPlan;
  startDate: string;
  endDate: string;
  fee: number;
  amountPaid: number;
  paymentMode: PaymentMode;
  notes: string;
  consentGiven: boolean;
  optedOut?: boolean;
}

export function applyClientUpdate(
  store: ClientDataStore,
  clientId: string,
  input: UpdateClientInput,
  now: Date = new Date()
): { nextStore: ClientDataStore; client: ClientRecord } {
  const index = store.clients.findIndex((c) => c.id === clientId);
  if (index === -1) {
    throw new DomainError(`Client ${clientId} was not found.`, 404);
  }

  const normalizedPhone = normalizeIndianPhone(input.phone);
  if (!normalizedPhone) {
    throw new DomainError(
      'Enter a valid 10-digit Indian phone number (+91).',
      400
    );
  }

  if (!input.consentGiven) {
    throw new DomainError(
      'Client consent is required for data storage and renewal reminders.',
      400
    );
  }

  const fee = Math.round(input.fee);
  const amountPaid = Math.round(input.amountPaid);
  if (amountPaid > fee) {
    throw new DomainError(
      'Amount paid cannot exceed the membership fee.',
      400
    );
  }

  if (input.endDate < input.startDate) {
    throw new DomainError(
      'End date cannot be earlier than start date.',
      400
    );
  }

  const existing = store.clients[index];
  const nowIso = getNowISTIso(now);
  const todayIST = getTodayIST(now);
  const paymentDelta = amountPaid - existing.amountPaid;

  const updatedPaymentHistory = [...existing.paymentHistory];
  if (paymentDelta > 0) {
    updatedPaymentHistory.push({
      id: `pay_${crypto.randomUUID().slice(0, 8)}`,
      date: todayIST,
      amount: paymentDelta,
      paymentMode: input.paymentMode,
      purpose: 'Balance settlement',
      notes: 'Updated via client profile edit',
      createdAt: nowIso,
    });
  }

  const datesOrPlanChanged =
    existing.plan !== input.plan ||
    existing.startDate !== input.startDate ||
    existing.endDate !== input.endDate ||
    existing.fee !== fee;

  const updatedRenewalHistory = [...existing.renewalHistory];
  if (datesOrPlanChanged) {
    updatedRenewalHistory.push({
      id: `ren_${crypto.randomUUID().slice(0, 8)}`,
      type: 'Adjusted',
      date: todayIST,
      plan: input.plan,
      startDate: input.startDate,
      endDate: input.endDate,
      fee,
      amountPaid,
      balanceDue: Math.max(0, fee - amountPaid),
      paymentMode: input.paymentMode,
      notes: 'Updated via client profile edit',
      createdAt: nowIso,
    });
  }

  const updated: ClientRecord = {
    ...existing,
    fullName: input.fullName.trim(),
    phone: normalizedPhone,
    email: input.email.trim(),
    gender: input.gender,
    dateOfBirth: input.dateOfBirth.trim(),
    address: input.address.trim(),
    emergencyContact: input.emergencyContact.trim(),
    joinDate: input.joinDate,
    plan: input.plan,
    startDate: input.startDate,
    endDate: input.endDate,
    fee,
    amountPaid,
    balanceDue: Math.max(0, fee - amountPaid),
    paymentMode: input.paymentMode,
    notes: input.notes.trim(),
    consentGiven: input.consentGiven,
    optedOut:
      input.optedOut !== undefined ? Boolean(input.optedOut) : existing.optedOut,
    renewalHistory: updatedRenewalHistory,
    paymentHistory: updatedPaymentHistory,
    updatedAt: nowIso,
  };

  const nextClients = [...store.clients];
  nextClients[index] = updated;

  return {
    nextStore: {
      ...store,
      clients: nextClients,
    },
    client: updated,
  };
}

export interface RenewClientInput {
  plan: MembershipPlan;
  fee: number;
  amountPaid: number;
  paymentMode: PaymentMode;
  customEndDate?: string;
  notes?: string;
}

export function applyClientRenewal(
  store: ClientDataStore,
  clientId: string,
  input: RenewClientInput,
  now: Date = new Date()
): { nextStore: ClientDataStore; client: ClientRecord } {
  const index = store.clients.findIndex((c) => c.id === clientId);
  if (index === -1) {
    throw new DomainError(`Client ${clientId} was not found.`, 404);
  }

  const existing = store.clients[index];
  const todayIST = getTodayIST(now);
  const nowIso = getNowISTIso(now);

  const fee = Math.round(input.fee);
  const amountPaid = Math.round(input.amountPaid);
  if (amountPaid > fee) {
    throw new DomainError(
      'Amount paid cannot exceed the renewal fee.',
      400
    );
  }
  const balanceDue = Math.max(0, fee - amountPaid);

  const { startDate, endDate } = calculateRenewalDates(
    existing.endDate,
    input.plan,
    todayIST,
    input.customEndDate
  );

  if (endDate < startDate) {
    throw new DomainError(
      'Renewal end date cannot be earlier than renewal start date.',
      400
    );
  }

  const renewalEntry = {
    id: `ren_${crypto.randomUUID().slice(0, 8)}`,
    type: 'Renewed' as const,
    date: todayIST,
    plan: input.plan,
    startDate,
    endDate,
    fee,
    amountPaid,
    balanceDue,
    paymentMode: input.paymentMode,
    notes: input.notes?.trim() || undefined,
    createdAt: nowIso,
  };

  const nextPaymentHistory = [...existing.paymentHistory];
  if (amountPaid > 0) {
    nextPaymentHistory.push({
      id: `pay_${crypto.randomUUID().slice(0, 8)}`,
      date: todayIST,
      amount: amountPaid,
      paymentMode: input.paymentMode,
      purpose: 'Renewal',
      notes: input.notes?.trim() || `${input.plan} renewal`,
      createdAt: nowIso,
    });
  }

  const updated: ClientRecord = {
    ...existing,
    plan: input.plan,
    startDate,
    endDate,
    fee,
    amountPaid,
    balanceDue,
    paymentMode: input.paymentMode,
    renewalHistory: [...existing.renewalHistory, renewalEntry],
    paymentHistory: nextPaymentHistory,
    updatedAt: nowIso,
  };

  const nextClients = [...store.clients];
  nextClients[index] = updated;

  return {
    nextStore: {
      ...store,
      clients: nextClients,
    },
    client: updated,
  };
}

export function applyClientDeletion(
  store: ClientDataStore,
  clientId: string
): { nextStore: ClientDataStore; deletedClient: ClientRecord } {
  const index = store.clients.findIndex((c) => c.id === clientId);
  if (index === -1) {
    throw new DomainError(`Client ${clientId} was not found.`, 404);
  }

  const deletedClient = store.clients[index];
  const nextClients = store.clients.filter((c) => c.id !== clientId);

  return {
    nextStore: {
      ...store,
      clients: nextClients,
    },
    deletedClient,
  };
}

export function recordClientReminder(
  store: ClientDataStore,
  clientId: string,
  channel: ReminderChannel,
  now: Date = new Date()
): { nextStore: ClientDataStore; client: ClientRecord } {
  const index = store.clients.findIndex((c) => c.id === clientId);
  if (index === -1) {
    throw new DomainError(`Client ${clientId} was not found.`, 404);
  }

  const nowIso = getNowISTIso(now);
  const existing = store.clients[index];
  const updated: ClientRecord = {
    ...existing,
    lastRemindedOn: nowIso,
    lastReminderChannel: channel,
    updatedAt: nowIso,
  };

  const nextClients = [...store.clients];
  nextClients[index] = updated;

  return {
    nextStore: {
      ...store,
      clients: nextClients,
    },
    client: updated,
  };
}

export function computeDashboardSummary(
  clients: ClientRecord[],
  todayIST: string = getTodayIST()
): DashboardSummary {
  const enriched = enrichClients(clients, todayIST);

  const activeClients = enriched.filter((c) => c.isActive).length;
  const expiringSoonClients = enriched.filter(
    (c) => c.status === 'expiring'
  ).length;
  const expiredClients = enriched.filter(
    (c) => c.status === 'expired'
  ).length;
  const totalBalanceDue = enriched.reduce((sum, c) => sum + c.balanceDue, 0);

  const recentRegistrations = [...enriched]
    .sort((a, b) => {
      if (a.joinDate !== b.joinDate) {
        return b.joinDate.localeCompare(a.joinDate);
      }
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, 5);

  return {
    totalClients: enriched.length,
    activeClients,
    expiringSoonClients,
    expiredClients,
    totalBalanceDue,
    recentRegistrations,
    todayIST,
  };
}

export type ExpiringFilter = '7' | '15' | '30' | '60' | 'expired' | 'all';

export function filterExpiringClients(
  clients: ClientRecord[],
  filter: ExpiringFilter,
  todayIST: string = getTodayIST()
): ClientWithStatus[] {
  const enriched = enrichClients(clients, todayIST);

  if (filter === 'all') {
    return [...enriched].sort((a, b) => a.endDate.localeCompare(b.endDate));
  }

  if (filter === 'expired') {
    return enriched
      .filter((c) => c.status === 'expired')
      .sort((a, b) => a.daysOverdue - b.daysOverdue);
  }

  const maxDays = Number(filter);
  return enriched
    .filter((c) => c.isActive && c.daysRemaining <= maxDays)
    .sort((a, b) => a.daysRemaining - b.daysRemaining);
}
