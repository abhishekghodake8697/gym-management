import { describe, expect, it } from 'vitest';
import {
  applyClientRenewal,
  buildNewClientRecord,
  computeDashboardSummary,
  DomainError,
  filterExpiringClients,
  findClientsByPhone,
} from '@/lib/domain/clients-service';
import { normalizeIndianPhone } from '@/lib/domain/phone';
import type { ClientDataStore } from '@/lib/domain/types';

function createEmptyStore(): ClientDataStore {
  return {
    version: 1,
    nextSequence: 1,
    updatedAt: '2026-12-25T10:00:00+05:30',
    clients: [],
  };
}

describe('Client Domain, Renewal & Phone Logic', () => {
  it('normalizes Indian phone formats consistently', () => {
    expect(normalizeIndianPhone('9820145110')).toBe('+919820145110');
    expect(normalizeIndianPhone('+91 98201 45110')).toBe('+919820145110');
    expect(normalizeIndianPhone('09820145110')).toBe('+919820145110');
    expect(normalizeIndianPhone('919820145110')).toBe('+919820145110');
    expect(normalizeIndianPhone('12345')).toBeNull();
    expect(normalizeIndianPhone('9999999999')).toBeNull();
  });

  it('generates sequential unique IDs, computes balance due, and detects duplicate phone numbers', () => {
    const store0 = createEmptyStore();
    const { nextStore: store1, client: c1 } = buildNewClientRecord(
      store0,
      {
        fullName: 'Priya Nair',
        phone: '9820145110',
        email: 'priya@example.com',
        gender: 'Female',
        dateOfBirth: '1995-04-12',
        address: 'Bandra West',
        emergencyContact: '9820145111',
        joinDate: '2026-09-29',
        plan: 'Quarterly',
        startDate: '2026-09-29',
        endDate: '2026-12-28',
        fee: 4500,
        amountPaid: 3000,
        paymentMode: 'UPI',
        notes: 'Morning slot',
        consentGiven: true,
      },
      new Date('2026-09-29T07:00:00+05:30')
    );

    expect(c1.id).toBe('GM-001');
    expect(c1.phone).toBe('+919820145110');
    expect(c1.balanceDue).toBe(1500);
    expect(c1.renewalHistory).toHaveLength(1);
    expect(c1.paymentHistory).toHaveLength(1);

    const dupes = findClientsByPhone(store1.clients, '+91 98201 45110');
    expect(dupes).toHaveLength(1);
    expect(dupes[0].id).toBe('GM-001');
    expect(findClientsByPhone(store1.clients, '+91 98201 45110', 'GM-001')).toHaveLength(0);
  });

  it('rejects overpayments and missing consent', () => {
    const store0 = createEmptyStore();

    expect(() =>
      buildNewClientRecord(store0, {
        fullName: 'Test User',
        phone: '9820145110',
        email: '',
        gender: 'Male',
        dateOfBirth: '',
        address: '',
        emergencyContact: '',
        joinDate: '2026-12-25',
        plan: 'Monthly',
        startDate: '2026-12-25',
        endDate: '2027-01-24',
        fee: 1500,
        amountPaid: 2000,
        paymentMode: 'Cash',
        notes: '',
        consentGiven: true,
      })
    ).toThrow(DomainError);

    expect(() =>
      buildNewClientRecord(store0, {
        fullName: 'Test User',
        phone: '9820145110',
        email: '',
        gender: 'Male',
        dateOfBirth: '',
        address: '',
        emergencyContact: '',
        joinDate: '2026-12-25',
        plan: 'Monthly',
        startDate: '2026-12-25',
        endDate: '2027-01-24',
        fee: 1500,
        amountPaid: 1500,
        paymentMode: 'Cash',
        notes: '',
        consentGiven: false,
      })
    ).toThrow(DomainError);
  });

  it('renews active client from current end date and expired client from today, recording history', () => {
    const store0 = createEmptyStore();
    const { nextStore: store1 } = buildNewClientRecord(
      store0,
      {
        fullName: 'Priya Nair',
        phone: '9820145110',
        email: 'priya@example.com',
        gender: 'Female',
        dateOfBirth: '',
        address: '',
        emergencyContact: '',
        joinDate: '2026-09-29',
        plan: 'Quarterly',
        startDate: '2026-09-29',
        endDate: '2026-12-28',
        fee: 4500,
        amountPaid: 4500,
        paymentMode: 'UPI',
        notes: '',
        consentGiven: true,
      },
      new Date('2026-09-29T07:00:00+05:30')
    );

    const { nextStore: store2 } = buildNewClientRecord(
      store1,
      {
        fullName: 'Imran Khan',
        phone: '9892112209',
        email: 'imran@example.com',
        gender: 'Male',
        dateOfBirth: '',
        address: '',
        emergencyContact: '',
        joinDate: '2026-11-11',
        plan: 'Monthly',
        startDate: '2026-11-11',
        endDate: '2026-12-10',
        fee: 1800,
        amountPaid: 1800,
        paymentMode: 'Cash',
        notes: '',
        consentGiven: true,
      },
      new Date('2026-11-11T07:00:00+05:30')
    );

    const renewNow = new Date('2026-12-25T12:00:00+05:30');

    const { nextStore: store3, client: renewedActive } = applyClientRenewal(
      store2,
      'GM-001',
      { plan: 'Quarterly', fee: 4500, amountPaid: 4500, paymentMode: 'UPI' },
      renewNow
    );

    expect(renewedActive.startDate).toBe('2026-12-29');
    expect(renewedActive.endDate).toBe('2027-03-28');
    expect(renewedActive.renewalHistory).toHaveLength(2);
    expect(renewedActive.paymentHistory).toHaveLength(2);

    const { nextStore: store4, client: renewedExpired } = applyClientRenewal(
      store3,
      'GM-002',
      { plan: 'Monthly', fee: 1800, amountPaid: 1000, paymentMode: 'Cash' },
      renewNow
    );

    expect(renewedExpired.startDate).toBe('2026-12-25');
    expect(renewedExpired.endDate).toBe('2027-01-24');
    expect(renewedExpired.balanceDue).toBe(800);
    expect(renewedExpired.renewalHistory[1].type).toBe('Renewed');

    const summary = computeDashboardSummary(store4.clients, '2026-12-25');
    expect(summary.totalClients).toBe(2);
    expect(summary.activeClients).toBe(2);
    expect(summary.expiredClients).toBe(0);
    expect(summary.expiringSoonClients).toBe(1); // GM-002 ends in 30 days
    expect(summary.totalBalanceDue).toBe(800);

    const expiring30 = filterExpiringClients(store4.clients, '30', '2026-12-25');
    expect(expiring30.map((c) => c.id)).toEqual(['GM-002']);
  });
});
