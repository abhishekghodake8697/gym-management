import { describe, expect, it } from 'vitest';
import {
  escapeSpreadsheetValue,
  generateClientsWorkbookBuffer,
} from '@/lib/domain/excel';
import type { ClientWithStatus } from '@/lib/domain/types';

describe('Spreadsheet Formula Injection Escaping & Excel Generation', () => {
  it('escapes all dangerous leading spreadsheet formula characters', () => {
    expect(escapeSpreadsheetValue('=cmd|"/C calc"!A0')).toBe(
      '\'=cmd|"/C calc"!A0'
    );
    expect(escapeSpreadsheetValue('+919820145110')).toBe("'+919820145110");
    expect(escapeSpreadsheetValue('-10+20')).toBe("'-10+20");
    expect(escapeSpreadsheetValue('@SUM(1+1)*cmd')).toBe("'@SUM(1+1)*cmd");
    expect(escapeSpreadsheetValue('\t=1+1')).toBe("'\t=1+1");
    expect(escapeSpreadsheetValue('\r=1+1')).toBe("'\r=1+1");
    expect(escapeSpreadsheetValue('  =HYPERLINK("http://evil")')).toBe(
      '\'  =HYPERLINK("http://evil")'
    );
  });

  it('leaves benign strings untouched', () => {
    expect(escapeSpreadsheetValue('Priya Nair')).toBe('Priya Nair');
    expect(escapeSpreadsheetValue('GM-001')).toBe('GM-001');
    expect(escapeSpreadsheetValue('Quarterly')).toBe('Quarterly');
    expect(escapeSpreadsheetValue('')).toBe('');
    expect(escapeSpreadsheetValue(null)).toBe('');
  });

  it('generates a valid non-empty XLSX buffer for filtered clients', async () => {
    const sample: ClientWithStatus[] = [
      {
        id: 'GM-001',
        fullName: '=InjectedName',
        phone: '+919820145110',
        email: 'priya@example.com',
        gender: 'Female',
        dateOfBirth: '1995-04-12',
        address: 'Bandra',
        emergencyContact: '9820145111',
        joinDate: '2026-09-29',
        plan: 'Quarterly',
        startDate: '2026-09-29',
        endDate: '2026-12-28',
        fee: 4500,
        amountPaid: 4500,
        balanceDue: 0,
        paymentMode: 'UPI',
        notes: '@note',
        consentGiven: true,
        consentGivenAt: '2026-09-29T07:15:00+05:30',
        renewalHistory: [],
        paymentHistory: [],
        lastRemindedOn: null,
        lastReminderChannel: null,
        createdAt: '2026-09-29T07:15:00+05:30',
        updatedAt: '2026-09-29T07:15:00+05:30',
        status: 'expiring',
        daysRemaining: 3,
        daysOverdue: 0,
        isActive: true,
      },
    ];

    const buffer = await generateClientsWorkbookBuffer(
      sample,
      'Expiring 60 days',
      '2026-12-25'
    );
    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.byteLength).toBeGreaterThan(1000);
    // XLSX files are ZIP archives starting with "PK"
    expect(buffer.subarray(0, 2).toString('utf8')).toBe('PK');
  });
});
