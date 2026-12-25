'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  Mail,
  MessageCircle,
  Trash2,
} from 'lucide-react';
import { ClientForm } from '@/components/clients/ClientForm';
import { RenewFormCard } from '@/components/clients/RenewFormCard';
import { useToast } from '@/components/layout/ToastProvider';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { ExportExcelButton } from '@/components/ui/ExportExcelButton';
import { StatusBadge } from '@/components/ui/StatusBadge';
import {
  formatDisplayDate,
  formatINR,
  formatISTTimestamp,
  formatShortPeriod,
} from '@/lib/dates/ist';
import { hasMeaningfulFieldValue } from '@/lib/domain/display';
import { formatPhoneDisplay } from '@/lib/domain/phone';
import { buildWhatsAppReminderUrl } from '@/lib/domain/reminders';
import type { ClientWithStatus, UserPermissions } from '@/lib/domain/types';

interface ClientProfileViewProps {
  initialClient: ClientWithStatus;
  todayIST: string;
  gymName: string;
  initialEdit?: boolean;
  permissions?: UserPermissions;
}

export function ClientProfileView({
  initialClient,
  todayIST,
  gymName,
  initialEdit = false,
  permissions = {
    canDeleteClients: true,
    canExportExcel: true,
    canBroadcast: true,
    canManageLogins: false,
  },
}: ClientProfileViewProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [client, setClient] = useState<ClientWithStatus>(initialClient);
  const [editing, setEditing] = useState(initialEdit);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [recordingWa, setRecordingWa] = useState(false);

  const badgeLabel =
    client.status === 'expired'
      ? `Expired · ${client.daysOverdue}d ago`
      : client.daysRemaining === 0
      ? 'Expires today'
      : `${client.daysRemaining} ${client.daysRemaining === 1 ? 'day' : 'days'} left`;

  async function handleWhatsAppReminder() {
    const waUrl = buildWhatsAppReminderUrl(client, gymName, todayIST);
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    setRecordingWa(true);
    try {
      const res = await fetch(
        `/api/clients/${encodeURIComponent(client.id)}/remind`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: 'WhatsApp' }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        client?: ClientWithStatus;
        error?: string;
      };
      if (res.ok && data.client) {
        setClient(data.client);
        showToast({
          variant: 'success',
          title: 'WhatsApp reminder opened',
          description: `Reminder date updated for ${data.client.fullName}.`,
        });
      } else {
        showToast({
          variant: 'warning',
          title: "Opened WhatsApp, couldn't update reminder date",
        });
      }
    } catch {
      showToast({
        variant: 'warning',
        title: "Opened WhatsApp, couldn't update reminder date",
      });
    } finally {
      setRecordingWa(false);
    }
  }

  async function handleEmailReminder() {
    if (!client.email) {
      showToast({
        variant: 'warning',
        title: 'No email address on file',
        description: 'Add an email address via Edit or use WhatsApp reminder.',
      });
      return;
    }

    setSendingEmail(true);
    try {
      const res = await fetch(
        `/api/clients/${encodeURIComponent(client.id)}/remind`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: 'Email' }),
        }
      );
      const data = (await res.json().catch(() => ({}))) as {
        client?: ClientWithStatus;
        error?: string;
      };
      if (!res.ok || !data.client) {
        showToast({
          variant: 'error',
          title: "Couldn't send email",
          description: data.error || 'Please try again.',
        });
        setSendingEmail(false);
        return;
      }

      setClient(data.client);
      showToast({
        variant: 'success',
        title: `Email sent to ${data.client.email}`,
        description: 'Reminder recorded.',
      });
    } catch {
      showToast({
        variant: 'error',
        title: "Couldn't send email",
        description: 'Check your connection and try again.',
      });
    } finally {
      setSendingEmail(false);
    }
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/clients/${encodeURIComponent(client.id)}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast({
          variant: 'error',
          title: "Couldn't remove client",
          description: data.error || 'Please try again.',
        });
        setDeleting(false);
        return;
      }

      showToast({
        variant: 'success',
        title: 'Client removed',
      });
      router.push('/clients');
      router.refresh();
    } catch {
      showToast({
        variant: 'error',
        title: "Couldn't remove client",
        description: 'Check your connection and try again.',
      });
      setDeleting(false);
    }
  }

  if (editing) {
    return (
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to profile
            </button>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-white">
              Edit client · {client.id}
            </h1>
          </div>
        </div>

        <ClientForm
          mode="edit"
          initialClient={client}
          initialTodayIST={todayIST}
          onSaved={(updated) => {
            setClient(updated);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      </div>
    );
  }

  const sortedRenewals = [...client.renewalHistory].reverse();
  const sortedPayments = [...client.paymentHistory].reverse();
  const showEmergencyContact = hasMeaningfulFieldValue(client.emergencyContact);
  const showAddress = hasMeaningfulFieldValue(client.address);

  return (
    <div className="space-y-6">
      {/* Top breadcrumb + header */}
      <div>
        <Link
          href="/clients"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All clients
        </Link>

        <div className="mt-2.5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {client.fullName}
            </h1>
            <span className="rounded-full border border-white/15 bg-white/6 px-2.5 py-0.5 font-mono text-xs text-slate-300">
              {client.id}
            </span>
            <StatusBadge status={client.status} label={badgeLabel} />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit
            </button>

            <button
              type="button"
              disabled={recordingWa}
              onClick={handleWhatsAppReminder}
              className="btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium"
            >
              <MessageCircle className="h-3.5 w-3.5 text-emerald-300" />
              {recordingWa ? 'Opening...' : 'WhatsApp reminder'}
            </button>

            <button
              type="button"
              disabled={sendingEmail || !client.email}
              title={
                client.email
                  ? `Send reminder to ${client.email}`
                  : 'No email address on file'
              }
              onClick={handleEmailReminder}
              className="btn-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium"
            >
              <Mail className="h-3.5 w-3.5 text-teal-300" />
              {sendingEmail ? 'Sending...' : 'Email reminder'}
            </button>

            {permissions.canExportExcel ? (
              <ExportExcelButton
                label="Export Excel"
                clientId={client.id}
                className="px-3.5 py-2 text-xs"
                successSubtitle={`Exported ${client.fullName}'s profile & history.`}
              />
            ) : null}

            {permissions.canDeleteClients ? (
              <button
                type="button"
                onClick={() => setDeleteDialogOpen(true)}
                className="btn-danger-glass inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* 3-Column Glass Layout matching mockup */}
      <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-3">
        {/* Column 1: Details */}
        <section className="glass-card flex h-full flex-col p-6">
          <h2 className="text-base font-semibold text-white">Details</h2>
          <dl className="mt-4 flex flex-col gap-3.5 text-sm">
            <div>
              <dt className="text-xs text-slate-400">Phone</dt>
              <dd className="mt-0.5 font-medium text-slate-100">
                {formatPhoneDisplay(client.phone)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-400">Email</dt>
              <dd className="mt-0.5 break-all text-slate-100">
                {client.email || <span className="text-slate-500">Not provided</span>}
              </dd>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-xs text-slate-400">Gender</dt>
                <dd className="mt-0.5 text-slate-100">{client.gender}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Date of birth</dt>
                <dd className="mt-0.5 text-slate-100">
                  {client.dateOfBirth
                    ? formatDisplayDate(client.dateOfBirth)
                    : '—'}
                </dd>
              </div>
            </div>
            {showEmergencyContact ? (
              <div>
                <dt className="text-xs text-slate-400">Emergency contact</dt>
                <dd className="mt-0.5 text-slate-100">
                  {client.emergencyContact.trim()}
                </dd>
              </div>
            ) : null}
            {showAddress ? (
              <div>
                <dt className="text-xs text-slate-400">Address</dt>
                <dd className="mt-0.5 text-slate-200">
                  {client.address.trim()}
                </dd>
              </div>
            ) : null}

            <div className="border-t border-white/10 pt-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-xs text-slate-400">Join date</dt>
                  <dd className="mt-0.5 text-slate-100">
                    {formatDisplayDate(client.joinDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-400">Plan</dt>
                  <dd className="mt-0.5 font-medium text-white">{client.plan}</dd>
                </div>
              </div>
            </div>

            <div>
              <dt className="text-xs text-slate-400">Period</dt>
              <dd className="mt-0.5 font-medium text-slate-100">
                {formatShortPeriod(client.startDate, client.endDate)}
              </dd>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <dt className="text-xs text-slate-400">Fee</dt>
                <dd className="mt-0.5 font-medium text-slate-100">
                  {formatINR(client.fee)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Fee paid</dt>
                <dd className="mt-0.5 font-medium text-emerald-300">
                  {formatINR(client.amountPaid)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Balance</dt>
                <dd
                  className={`mt-0.5 font-semibold ${
                    client.balanceDue > 0
                      ? 'text-amber-300'
                      : 'text-slate-100'
                  }`}
                >
                  {formatINR(client.balanceDue)}
                </dd>
              </div>
            </div>

            <div>
              <dt className="text-xs text-slate-400">Payment mode</dt>
              <dd className="mt-0.5 text-slate-100">{client.paymentMode}</dd>
            </div>
          </dl>
        </section>

        {/* Column 2: Renew membership */}
        <section id="renew" className="flex h-full flex-col">
          <RenewFormCard
            client={client}
            todayIST={todayIST}
            onRenewed={(updated) => setClient(updated)}
          />
        </section>

        {/* Column 3: History */}
        <section className="glass-card flex h-full flex-col p-6">
          <h2 className="shrink-0 text-base font-semibold text-white">
            History
          </h2>

          <div className="mt-4 lg:relative lg:flex-1">
            <div className="glass-scroll flex flex-col gap-5 lg:absolute lg:inset-0 lg:overflow-y-auto lg:pr-1.5">
              <p className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs text-slate-300">
                Last reminded:{' '}
                <span className="font-medium text-white">
                  {client.lastRemindedOn
                    ? `${formatISTTimestamp(client.lastRemindedOn)} (${client.lastReminderChannel ?? 'Unknown'})`
                    : 'not yet'}
                </span>
              </p>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Membership timeline
                </h3>
                <ul className="mt-2.5 space-y-2.5">
                  {sortedRenewals.map((entry) => (
                    <li
                      key={entry.id}
                      className="rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 font-medium text-slate-100">
                        <span>
                          {formatDisplayDate(entry.date)} · {entry.type}, {entry.plan}
                        </span>
                        <span className="text-teal-300">
                          {formatINR(entry.fee)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                        <span>
                          {formatShortPeriod(entry.startDate, entry.endDate)}
                        </span>
                        <span>
                          Paid {formatINR(entry.amountPaid)} ({entry.paymentMode})
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Payment ledger
                </h3>
                {sortedPayments.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-400">
                    No payments recorded yet.
                  </p>
                ) : (
                  <ul className="mt-2.5 space-y-2">
                    {sortedPayments.map((pay) => (
                      <li
                        key={pay.id}
                        className="flex items-center justify-between rounded-xl border border-white/8 bg-white/[0.03] px-3.5 py-2 text-xs"
                      >
                        <div>
                          <div className="font-medium text-slate-200">
                            {pay.purpose}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {formatDisplayDate(pay.date)} · {pay.paymentMode}
                          </div>
                        </div>
                        <span className="font-semibold text-emerald-300">
                          {formatINR(pay.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      {permissions.canDeleteClients ? (
        <ConfirmDialog
          open={deleteDialogOpen}
          title={`Remove ${client.fullName} from the client list?`}
          description="This also removes their membership and payment history."
          confirmLabel="Remove"
          loading={deleting}
          onConfirm={handleConfirmDelete}
          onCancel={() => setDeleteDialogOpen(false)}
        />
      ) : null}
    </div>
  );
}
