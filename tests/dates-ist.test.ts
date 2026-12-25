import { describe, expect, it } from 'vitest';
import {
  addDaysIST,
  addMonthsClampedIST,
  calculatePlanEndDate,
  calculateRenewalDates,
  diffCalendarDays,
  formatShortPeriod,
  getMembershipStatus,
  getTodayIST,
  isValidDateString,
} from '@/lib/dates/ist';

describe('Asia/Kolkata (IST) Date Utilities', () => {
  it('computes today in Asia/Kolkata regardless of UTC date boundary', () => {
    // 2026-12-25T19:00:00Z is already 2026-12-26T00:30:00+05:30 in IST
    const utcEvening = new Date('2026-12-25T19:00:00Z');
    expect(getTodayIST(utcEvening)).toBe('2026-12-26');

    // 2026-12-25T18:29:59Z is 2026-12-25T23:59:59+05:30 in IST
    const justBeforeIstMidnight = new Date('2026-12-25T18:29:59Z');
    expect(getTodayIST(justBeforeIstMidnight)).toBe('2026-12-25');
  });

  it('validates real calendar dates including leap years', () => {
    expect(isValidDateString('2024-02-29')).toBe(true);
    expect(isValidDateString('2026-02-29')).toBe(false);
    expect(isValidDateString('2026-04-31')).toBe(false);
    expect(isValidDateString('2026-12-25')).toBe(true);
    expect(isValidDateString('25-12-2026')).toBe(false);
  });

  it('calculates plan end dates cleanly for Monthly, Quarterly, Half-yearly, Yearly', () => {
    expect(calculatePlanEndDate('2026-12-25', 'Monthly')).toBe('2027-01-24');
    expect(calculatePlanEndDate('2026-09-29', 'Quarterly')).toBe('2026-12-28');
    expect(calculatePlanEndDate('2026-07-20', 'Half-yearly')).toBe('2027-01-19');
    expect(calculatePlanEndDate('2026-08-15', 'Yearly')).toBe('2027-08-14');
    expect(calculatePlanEndDate('2026-01-01', 'Monthly')).toBe('2026-01-31');
  });

  it('handles month-end clamping and leap year anniversaries', () => {
    expect(addMonthsClampedIST('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsClampedIST('2024-01-31', 1)).toBe('2024-02-29');
    expect(calculatePlanEndDate('2023-03-01', 'Yearly')).toBe('2024-02-29');
    expect(addDaysIST('2026-12-31', 1)).toBe('2027-01-01');
    expect(diffCalendarDays('2026-12-25', '2027-01-06')).toBe(12);
  });

  it('computes status, remaining days, and overdue days properly', () => {
    const today = '2026-12-25';

    expect(getMembershipStatus('2026-12-28', today)).toEqual({
      status: 'expiring',
      daysRemaining: 3,
      daysOverdue: 0,
      isActive: true,
    });

    expect(getMembershipStatus('2026-12-25', today)).toEqual({
      status: 'expiring',
      daysRemaining: 0,
      daysOverdue: 0,
      isActive: true,
    });

    expect(getMembershipStatus('2027-02-23', today)).toEqual({
      status: 'expiring',
      daysRemaining: 60,
      daysOverdue: 0,
      isActive: true,
    });

    expect(getMembershipStatus('2027-02-24', today)).toEqual({
      status: 'active',
      daysRemaining: 61,
      daysOverdue: 0,
      isActive: true,
    });

    expect(getMembershipStatus('2026-12-10', today)).toEqual({
      status: 'expired',
      daysRemaining: 0,
      daysOverdue: 15,
      isActive: false,
    });
  });

  it('extends active memberships from current end date + 1 day and expired from today', () => {
    const today = '2026-12-25';

    // Still active: ends 2026-12-28 -> renews 2026-12-29 to 2027-03-28
    const activeRenewal = calculateRenewalDates('2026-12-28', 'Quarterly', today);
    expect(activeRenewal).toEqual({
      startDate: '2026-12-29',
      endDate: '2027-03-28',
      extendedFromCurrent: true,
    });
    expect(formatShortPeriod(activeRenewal.startDate, activeRenewal.endDate)).toBe(
      '29 Dec 2026 – 28 Mar 2027'
    );

    // Ends today: still active today -> extends starting tomorrow
    const endsTodayRenewal = calculateRenewalDates('2026-12-25', 'Monthly', today);
    expect(endsTodayRenewal).toEqual({
      startDate: '2026-12-26',
      endDate: '2027-01-25',
      extendedFromCurrent: true,
    });

    // Already expired: ended 2026-12-10 -> starts from today (2026-12-25)
    const expiredRenewal = calculateRenewalDates('2026-12-10', 'Monthly', today);
    expect(expiredRenewal).toEqual({
      startDate: '2026-12-25',
      endDate: '2027-01-24',
      extendedFromCurrent: false,
    });
  });
});
