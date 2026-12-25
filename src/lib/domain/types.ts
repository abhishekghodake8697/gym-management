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

export type BroadcastAudience = 'active_only';

export type BroadcastMessageType = 'custom' | 'holiday';

export type BroadcastChannelStatus =
  | 'none'
  | 'pending'
  | 'delivered'
  | 'failed'
  | 'skipped';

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
  optedOut?: boolean;
  renewalHistory: RenewalHistoryEntry[];
  paymentHistory: PaymentHistoryEntry[];
  lastRemindedOn: string | null;
  lastReminderChannel: ReminderChannel | null;
  createdAt: string;
  updatedAt: string;
}

export interface BroadcastRecipientRecord {
  clientId: string;
  fullName: string;
  phone: string;
  email: string;
  emailStatus: BroadcastChannelStatus;
  whatsappStatus: BroadcastChannelStatus;
  skipReason?: string;
  errorNote?: string;
  updatedAt: string;
}

export interface BroadcastCounts {
  targeted: number;
  sent: number;
  delivered: number;
  failed: number;
  skipped: number;
  pending: number;
}

export interface BroadcastRecord {
  id: string;
  createdAt: string;
  updatedAt: string;
  audience: BroadcastAudience;
  messageType: BroadcastMessageType;
  channels: {
    whatsapp: boolean;
    email: boolean;
  };
  subject: string;
  message: string;
  recipients: BroadcastRecipientRecord[];
  counts: BroadcastCounts;
}

export interface ClientDataStore {
  version: number;
  nextSequence: number;
  updatedAt: string;
  clients: ClientRecord[];
  broadcasts?: BroadcastRecord[];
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
