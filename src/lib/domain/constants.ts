import type { Gender, MembershipPlan, PaymentMode } from '@/lib/domain/types';

export const GENDER_OPTIONS: readonly Gender[] = [
  'Female',
  'Male',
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

export const PLAN_DROPDOWN_OPTIONS: readonly {
  value: MembershipPlan;
  label: string;
  description: string;
}[] = [
  { value: 'Monthly', label: 'Monthly', description: '1 month' },
  { value: 'Quarterly', label: 'Quarterly', description: '3 months' },
  { value: 'Half-yearly', label: 'Half-yearly', description: '6 months' },
  { value: 'Yearly', label: 'Yearly', description: '12 months' },
  { value: 'Custom', label: 'Custom', description: 'Choose dates' },
];

export const PAYMENT_MODE_DROPDOWN_OPTIONS: readonly {
  value: PaymentMode;
  label: string;
}[] = PAYMENT_MODE_OPTIONS.map((mode) => ({ value: mode, label: mode }));

export const GENDER_DROPDOWN_OPTIONS: readonly {
  value: Gender;
  label: string;
}[] = GENDER_OPTIONS.map((gender) => ({ value: gender, label: gender }));

export const DEFAULT_PLAN_FEES: Record<MembershipPlan, number> = {
  Monthly: 1800,
  Quarterly: 4500,
  'Half-yearly': 8000,
  Yearly: 14500,
  Custom: 3000,
};
