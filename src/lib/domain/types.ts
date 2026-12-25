export type Gender = 'Male' | 'Female' | 'Other' | 'Prefer not to say';

export type MembershipPlan =
  | 'Monthly'
  | 'Quarterly'
  | 'Half-yearly'
  | 'Yearly'
  | 'Custom';

export type PaymentMode = 'UPI' | 'Cash' | 'Card' | 'Bank Transfer' | 'Other';

export type MembershipStatus = 'active' | 'expiring' | 'expired';

export type ReminderChannel = 'WhatsApp' | 'Email';

export interface RenewalHistoryEntry {
  id: string;
  type: 'Joined' | 'Renewed' | 'Adjusted';
  date: string; // YYYY-MM-DD (IST)
  plan: MembershipPlan;
  startDate: string; // YYYY-MM-DD (IST)
  endDate: string; // YYYY-MM-DD (IST)
  fee: number;
  amountPaid: number;
  balanceDue: number;
  paymentMode: PaymentMode;
  notes?: string;
  createdAt: string; // ISO-8601 with +05:30
}

export interface PaymentHistoryEntry {
  id: string;
  date: string; // YYYY-MM-DD (IST)
  amount: number;
  paymentMode: PaymentMode;
  purpose: 'Initial registration' | 'Renewal' | 'Balance settlement' | 'Adjustment';
  notes?: string;
  createdAt: string; // ISO-8601 with +05:30
}

export interface ClientRecord {
  id: string; // Unique member ID, e.g. GM-001
  fullName: string;
  phone: string; // Normalized +91XXXXXXXXXX
  email: string;
  gender: Gender;
  dateOfBirth: string; // YYYY-MM-DD or ''
  address: string;
  emergencyContact: string;
  joinDate: string; // YYYY-MM-DD (IST)
  plan: MembershipPlan;
  startDate: string; // YYYY-MM-DD (IST)
  endDate: string; // YYYY-MM-DD (IST)
  fee: number;
  amountPaid: number;
  balanceDue: number;
  paymentMode: PaymentMode;
  notes: string;
  consentGiven: boolean;
  consentGivenAt: string;
  renewalHistory: RenewalHistoryEntry[];
  paymentHistory: PaymentHistoryEntry[];
  lastRemindedOn: string | null;
  lastReminderChannel: ReminderChannel | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientDataStore {
  version: number;
  nextSequence: number;
  updatedAt: string;
  clients: ClientRecord[];
}

export interface ClientWithStatus extends ClientRecord {
  status: MembershipStatus;
  daysRemaining: number;
  daysOverdue: number;
  isActive: boolean;
}

export interface DashboardSummary {
  totalClients: number;
  activeClients: number; // All non-expired (endDate >= todayIST)
  expiringSoonClients: number; // 0 <= daysRemaining <= 60
  expiredClients: number; // endDate < todayIST
  totalBalanceDue: number;
  recentRegistrations: ClientWithStatus[];
  todayIST: string;
}
