import type { MembershipPlan, MembershipStatus } from '@/lib/domain/types';

export const IST_TIMEZONE = 'Asia/Kolkata';

const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const PLAN_MONTHS: Partial<Record<MembershipPlan, number>> = {
  Monthly: 1,
  Quarterly: 3,
  'Half-yearly': 6,
  Yearly: 12,
};

export const EXPIRING_SOON_WINDOW_DAYS = 60;

/**
 * Returns today's calendar date in Asia/Kolkata (IST) as YYYY-MM-DD.
 */
export function getTodayIST(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new Error('Failed to compute IST calendar date');
  }

  return `${year}-${month}-${day}`;
}

/**
 * Returns an ISO-8601 timestamp string explicitly anchored in +05:30 (Asia/Kolkata).
 */
export function getNowISTIso(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00';

  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}:${get('second')}+05:30`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidDateString(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [yStr, mStr, dStr] = dateStr.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);

  if (month < 1 || month > 12 || day < 1) {
    return false;
  }
  return day <= daysInMonth(year, month);
}

export function parseDateParts(dateStr: string): {
  year: number;
  month: number;
  day: number;
} {
  if (!isValidDateString(dateStr)) {
    throw new Error(`Invalid IST date string: "${dateStr}". Expected YYYY-MM-DD.`);
  }
  const [year, month, day] = dateStr.split('-').map(Number);
  return { year, month, day };
}

export function formatDateParts(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toUtcDayIndex(dateStr: string): number {
  const { year, month, day } = parseDateParts(dateStr);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/**
 * Adds a signed integer number of calendar days to a YYYY-MM-DD date string.
 */
export function addDaysIST(dateStr: string, days: number): string {
  const { year, month, day } = parseDateParts(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  return formatDateParts(
    dt.getUTCFullYear(),
    dt.getUTCMonth() + 1,
    dt.getUTCDate()
  );
}

/**
 * Adds calendar months to a YYYY-MM-DD string, clamping to the last day of the target month.
 */
export function addMonthsClampedIST(dateStr: string, months: number): string {
  const { year, month, day } = parseDateParts(dateStr);
  const zeroBasedMonth = month - 1 + months;
  const targetYear = year + Math.floor(zeroBasedMonth / 12);
  const targetMonthZero = ((zeroBasedMonth % 12) + 12) % 12;
  const targetMonth = targetMonthZero + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);
  return formatDateParts(targetYear, targetMonth, Math.min(day, maxDay));
}

/**
 * Signed integer difference in calendar days: (toDateStr - fromDateStr).
 */
export function diffCalendarDays(fromDateStr: string, toDateStr: string): number {
  return toUtcDayIndex(toDateStr) - toUtcDayIndex(fromDateStr);
}

/**
 * Computes the inclusive membership end date for a start date and plan.
 * Example: Monthly starting 2026-12-25 -> 2027-01-24.
 * Example: Quarterly starting 2026-09-29 -> 2026-12-28.
 */
export function calculatePlanEndDate(
  startDate: string,
  plan: MembershipPlan,
  customEndDate?: string
): string {
  parseDateParts(startDate);

  if (plan === 'Custom') {
    if (
      customEndDate &&
      isValidDateString(customEndDate) &&
      diffCalendarDays(startDate, customEndDate) >= 0
    ) {
      return customEndDate;
    }
    return addDaysIST(startDate, 29);
  }

  const months = PLAN_MONTHS[plan] ?? 1;
  const anniversary = addMonthsClampedIST(startDate, months);
  return addDaysIST(anniversary, -1);
}

export interface MembershipStatusInfo {
  status: MembershipStatus;
  daysRemaining: number;
  daysOverdue: number;
  isActive: boolean;
}

/**
 * Evaluates membership status in Asia/Kolkata calendar days.
 * - endDate < todayIST  => expired (daysRemaining: 0, daysOverdue > 0, isActive: false)
 * - 0 <= delta <= 60    => expiring (daysRemaining: delta, isActive: true)
 * - delta > 60          => active (daysRemaining: delta, isActive: true)
 */
export function getMembershipStatus(
  endDate: string,
  todayIST: string = getTodayIST()
): MembershipStatusInfo {
  const delta = diffCalendarDays(todayIST, endDate);

  if (delta < 0) {
    return {
      status: 'expired',
      daysRemaining: 0,
      daysOverdue: Math.abs(delta),
      isActive: false,
    };
  }

  if (delta <= EXPIRING_SOON_WINDOW_DAYS) {
    return {
      status: 'expiring',
      daysRemaining: delta,
      daysOverdue: 0,
      isActive: true,
    };
  }

  return {
    status: 'active',
    daysRemaining: delta,
    daysOverdue: 0,
    isActive: true,
  };
}

/**
 * Calculates renewal startDate and endDate:
 * - If still active (currentEndDate >= todayIST), starts the day after currentEndDate.
 * - If expired (currentEndDate < todayIST), starts from todayIST.
 */
export function calculateRenewalDates(
  currentEndDate: string,
  plan: MembershipPlan,
  todayIST: string = getTodayIST(),
  customEndDate?: string
): {
  startDate: string;
  endDate: string;
  extendedFromCurrent: boolean;
} {
  const isStillActive = diffCalendarDays(todayIST, currentEndDate) >= 0;
  const startDate = isStillActive ? addDaysIST(currentEndDate, 1) : todayIST;
  const endDate = calculatePlanEndDate(startDate, plan, customEndDate);

  return {
    startDate,
    endDate,
    extendedFromCurrent: isStillActive,
  };
}

/**
 * Formats YYYY-MM-DD as "28 Dec 2026" without shifting across local timezones.
 */
export function formatDisplayDate(dateStr: string): string {
  if (!dateStr || !isValidDateString(dateStr)) {
    return '—';
  }
  const { year, month, day } = parseDateParts(dateStr);
  const dd = String(day).padStart(2, '0');
  return `${dd} ${MONTHS_SHORT[month - 1]} ${year}`;
}

/**
 * Formats YYYY-MM-DD as "28-12-2026" (Indian DD-MM-YYYY format).
 */
export function formatNumericDate(dateStr: string): string {
  if (!dateStr || !isValidDateString(dateStr)) {
    return '—';
  }
  const { year, month, day } = parseDateParts(dateStr);
  return `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${year}`;
}

/**
 * Formats a membership period cleanly, e.g. "29 Sep – 28 Dec 2026" or "29 Dec 2026 – 28 Mar 2027".
 */
export function formatShortPeriod(startDate: string, endDate: string): string {
  if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
    return `${startDate} – ${endDate}`;
  }
  const start = parseDateParts(startDate);
  const end = parseDateParts(endDate);
  const sDay = String(start.day).padStart(2, '0');
  const eDay = String(end.day).padStart(2, '0');

  if (start.year === end.year) {
    return `${sDay} ${MONTHS_SHORT[start.month - 1]} – ${eDay} ${MONTHS_SHORT[end.month - 1]} ${end.year}`;
  }
  return `${sDay} ${MONTHS_SHORT[start.month - 1]} ${start.year} – ${eDay} ${MONTHS_SHORT[end.month - 1]} ${end.year}`;
}

/**
 * Formats an ISO timestamp in Asia/Kolkata (IST) for UI display.
 */
export function formatISTTimestamp(isoStr: string | null | undefined): string {
  if (!isoStr) {
    return 'not yet';
  }
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) {
    return isoStr;
  }

  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Formats an ISO timestamp as "DD/MM/YYYY" in Asia/Kolkata (IST), e.g. "26/12/2026".
 */
export function formatISTSlashDate(isoStr: string | null | undefined): string {
  if (!isoStr) return '—';
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) {
    return isValidDateString(isoStr)
      ? isoStr.split('-').reverse().join('/')
      : '—';
  }
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const day = parts.find((p) => p.type === 'day')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const year = parts.find((p) => p.type === 'year')?.value;
  if (!day || !month || !year) return '—';
  return `${day}/${month}/${year}`;
}

/**
 * Formats INR currency cleanly using Indian digit grouping.
 */
export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}
