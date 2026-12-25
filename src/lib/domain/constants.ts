import type { Gender, MembershipPlan, PaymentMode } from '@/lib/domain/types';

export const GENDER_OPTIONS: readonly Gender[] = [
  'Male',
  'Female',
  'Other',
  'Prefer not to say',
];

export const PLAN_OPTIONS: readonly MembershipPlan[] = [
  'Monthly',
  'Quarterly',
  'Half-yearly',
  'Yearly',
  'Custom',
];

export const PAYMENT_MODE_OPTIONS: readonly PaymentMode[] = [
  'UPI',
  'Cash',
  'Card',
  'Bank Transfer',
  'Other',
];

export const DEFAULT_PLAN_FEES: Record<MembershipPlan, number> = {
  Monthly: 1800,
  Quarterly: 4500,
  'Half-yearly': 8000,
  Yearly: 14500,
  Custom: 3000,
};
