'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  Download,
  Mail,
  MessageCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import { RenewFormCard } from '@/components/clients/RenewFormCard';
import { useToast } from '@/components/layout/ToastProvider';
import { DaysCircleBadge } from '@/components/ui/StatusBadge';
import { formatDisplayDate, formatISTTimestamp } from '@/lib/dates/ist';
import { buildWhatsAppReminderUrl } from '@/lib/domain/reminders';
import type { ClientWithStatus } from '@/lib/domain/types';

export type ExpiringTab = '7' | '15' | '30' | '60' | 'expired';

interface ExpiringViewProps {
  initialClients: ClientWithStatus[];
  todayIST: string;
  gymName: string;
  initialTab?: ExpiringTab;
}

export function ExpiringView({
  initialClients,
  todayIST,
  gymName,
  initialTab = '60',
}: ExpiringViewProps) {
  const { showToast } = useToast();
  const [clients, setClients] = useState<ClientWithStatus[]>(initialClients);
  const [activeTab, setActiveTab] = useState<ExpiringTab>(initialTab);
  const [exporting, setExporting] = useState(false);
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);
  const [recordingWaId, setRecordingWaId] = useState<string | null>(null);
  const [renewTarget, setRenewTarget] = useState<ClientWithStatus | null>(null);

  const counts = useMemo(() => {
    const expired = clients.filter((c) => c.status === 'expired').length;
    const within = (days: number) =>
      clients.filter((c) => c.isActive && c.daysRemaining <= days).length;

    return {
      '7': within(7),
      '15': within(15),
      '30': within(30),
      '60': within(60),
      expired,
    };
  }, [clients]);

  const filteredList = useMemo(() => {
    if (activeTab === 'expired') {
      return clients
        .filter((c) => c.status === 'expired')
        .sort((a, b) => a.daysOverdue - b.daysOverdue);
    }
    const maxDays = Number(activeTab);
    return clients
      .filter((c) => c.isActive && c.daysRemaining <= maxDays)
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
  }, [clients, activeTab]);

  async function handleExportExcel() {
    setExporting(true);
    try {
      const res = await fetch(`/api/export?filter=${activeTab}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(errData.error || 'Failed to generate Excel export.');
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `tungsten-fitness-${activeTab === 'expired' ? 'already-expired' : `expiring-${activeTab}d`}-${todayIST}.xlsx`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      showToast({
        variant: 'success',
        title: 'Excel file downloaded',
        description: `Exported ${filteredList.length} ${filteredList.length === 1 ? 'client' : 'clients'} cleanly.`,
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'Excel export failed',
        description:
          err instanceof Error ? err.message : 'Unable to export spreadsheet.',
      });
    } finally {
      setExporting(false);
    }
  }

  async function handleWhatsApp(client: ClientWithStatus) {
    const waUrl = buildWhatsAppReminderUrl(client, gymName, todayIST);
    window.open(waUrl, '_blank', 'noopener,noreferrer');

    setRecordingWaId(client.id);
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
      };
      if (res.ok && data.client) {
        setClients((prev) =>
          prev.map((c) => (c.id === data.client!.id ? data.client! : c))
        );
        showToast({
          variant: 'success',
          title: `WhatsApp opened for ${client.fullName}`,
          description: 'Last reminded timestamp updated.',
        });
      }
    } catch {
      // Non-fatal since wa.me already opened
    } finally {
      setRecordingWaId(null);
    }
  }

  async function handleEmail(client: ClientWithStatus) {
    if (!client.email) {
      showToast({
        variant: 'warning',
        title: 'No email on file',
        description: `${client.fullName} does not have an email address saved.`,
      });
      return;
    }

    setSendingEmailId(client.id);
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
          title: 'Failed to send email',
          description:
            data.error || 'Verify SMTP credentials and recipient email.',
        });
        return;
      }

      setClients((prev) =>
        prev.map((c) => (c.id === data.client!.id ? data.client! : c))
      );
      showToast({
        variant: 'success',
        title: `Reminder emailed to ${client.fullName}`,
        description: data.client.email,
      });
    } catch {
      showToast({
        variant: 'error',
        title: 'Network error while sending email reminder',
      });
    } finally {
      setSendingEmailId(null);
    }
  }

  const tabs: { id: ExpiringTab; label: string }[] = [
    { id: '7', label: `7 days` },
    { id: '15', label: `15 days` },
    { id: '30', label: `30 days` },
    { id: '60', label: `60 days` },
    { id: 'expired', label: `Already expired (${counts.expired})` },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Expiring soon
          </h1>
          <p className="mt-0.5 text-xs text-slate-400">
            Memberships sorted by urgency in IST · {counts['60']} expiring within 60 days
          </p>
        </div>

        <button
          type="button"
          disabled={exporting || filteredList.length === 0}
          onClick={handleExportExcel}
          className="btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm"
        >
          <Download className="h-4 w-4" />
          {exporting ? 'Exporting...' : 'Export to Excel'}
        </button>
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap items-center gap-2.5">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-xl px-4 py-2 text-sm font-medium transition ${
                active
                  ? 'btn-primary'
                  : 'btn-glass text-slate-200'
              }`}
            >
              {tab.label}
              {tab.id !== 'expired' ? (
                <span
                  className={`ml-2 text-xs ${
                    active ? 'opacity-80' : 'text-slate-400'
                  }`}
                >
                  ({counts[tab.id]})
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Table card */}
      <div className="glass-card p-5 sm:p-6">
        {filteredList.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-slate-200">
              {activeTab === 'expired'
                ? 'No expired memberships right now.'
                : `No memberships expiring within the next ${activeTab} days.`}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Try switching to another day window or check All clients.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs font-medium text-slate-400">
                  <th className="py-3 pr-4">Name</th>
                  <th className="py-3 pr-4">Plan</th>
                  <th className="py-3 pr-4">Ends</th>
                  <th className="py-3 pr-4">
                    {activeTab === 'expired' ? 'Overdue' : 'Days left'}
                  </th>
                  <th className="py-3 pr-4">Last reminded</th>
                  <th className="py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/8">
                {filteredList.map((client) => {
                  const isSendingEmail = sendingEmailId === client.id;
                  const isOpeningWa = recordingWaId === client.id;
                  return (
                    <tr
                      key={client.id}
                      className="transition hover:bg-white/[0.03]"
                    >
                      <td className="py-3.5 pr-4">
                        <Link
                          href={`/clients/${encodeURIComponent(client.id)}`}
                          className="font-medium text-white hover:text-teal-300"
                        >
                          {client.fullName}
                        </Link>
                        <div className="mt-0.5 text-xs text-slate-400">
                          {client.id} · {client.phone}
                        </div>
                      </td>
                      <td className="py-3.5 pr-4 text-slate-200">
                        {client.plan}
                      </td>
                      <td className="py-3.5 pr-4 text-slate-200">
                        {formatDisplayDate(client.endDate)}
                      </td>
                      <td className="py-3.5 pr-4">
                        <DaysCircleBadge
                          status={client.status}
                          daysRemaining={client.daysRemaining}
                          daysOverdue={client.daysOverdue}
                        />
                      </td>
                      <td className="py-3.5 pr-4 text-xs text-slate-300">
                        {client.lastRemindedOn ? (
                          <div>
                            <div>{formatISTTimestamp(client.lastRemindedOn)}</div>
                            <div className="text-[11px] text-slate-400">
                              via {client.lastReminderChannel ?? 'Unknown'}
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-500">Not yet</span>
                        )}
                      </td>
                      <td className="py-3.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={isOpeningWa}
                            onClick={() => handleWhatsApp(client)}
                            className="btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-emerald-300" />
                            WhatsApp
                          </button>

                          <button
                            type="button"
                            disabled={isSendingEmail || !client.email}
                            title={
                              client.email
                                ? `Email ${client.email}`
                                : 'No email address saved'
                            }
                            onClick={() => handleEmail(client)}
                            className="btn-glass inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                          >
                            <Mail className="h-3.5 w-3.5 text-teal-300" />
                            {isSendingEmail ? 'Sending...' : 'Email'}
                          </button>

                          <button
                            type="button"
                            onClick={() => setRenewTarget(client)}
                            className="btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
                          >
                            <RefreshCw className="h-3 w-3" />
                            Renew
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Quick Renew Modal */}
      {renewTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setRenewTarget(null)}
        >
          <div
            className="relative w-full max-w-md"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setRenewTarget(null)}
              aria-label="Close renewal dialog"
              className="absolute top-4 right-4 z-10 rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <RenewFormCard
              client={renewTarget}
              todayIST={todayIST}
              compactTitle={`Renew · ${renewTarget.fullName}`}
              onCancel={() => setRenewTarget(null)}
              onRenewed={(updated) => {
                setClients((prev) =>
                  prev.map((c) => (c.id === updated.id ? updated : c))
                );
                setRenewTarget(null);
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
