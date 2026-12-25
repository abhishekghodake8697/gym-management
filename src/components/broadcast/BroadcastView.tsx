'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Mail,
  MessageCircle,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import { useToast } from '@/components/layout/ToastProvider';
import { formatISTTimestamp } from '@/lib/dates/ist';
import { buildBroadcastWhatsAppMessage } from '@/lib/domain/broadcast';
import type {
  BroadcastMessageType,
  BroadcastRecord,
} from '@/lib/domain/types';

interface BroadcastViewProps {
  initialEligibleCount: number;
  initialBroadcasts: BroadcastRecord[];
  gymName: string;
  defaultTestEmail: string | null;
}

function getDefaultSubject(
  messageType: BroadcastMessageType,
  gymName: string
): string {
  return messageType === 'holiday'
    ? `Closure notice from ${gymName}`
    : `An update from ${gymName}`;
}

function getDefaultMessage(
  messageType: BroadcastMessageType,
  gymName: string
): string {
  return messageType === 'holiday'
    ? `${gymName} will remain closed tomorrow for maintenance. Regular batches resume the next day. Thank you.`
    : 'We are adding a new evening batch from Monday. Ask at the front desk for timings. Thank you.';
}

export function BroadcastView({
  initialEligibleCount,
  initialBroadcasts,
  gymName,
  defaultTestEmail,
}: BroadcastViewProps) {
  const { showToast } = useToast();

  const [eligibleCount, setEligibleCount] = useState(initialEligibleCount);
  const [broadcasts, setBroadcasts] =
    useState<BroadcastRecord[]>(initialBroadcasts);

  const [messageType, setMessageType] =
    useState<BroadcastMessageType>('custom');
  const [whatsappChecked, setWhatsappChecked] = useState(true);
  const [emailChecked, setEmailChecked] = useState(true);
  const [subject, setSubject] = useState(() =>
    getDefaultSubject('custom', gymName)
  );
  const [subjectTouched, setSubjectTouched] = useState(false);
  const [message, setMessage] = useState(() =>
    getDefaultMessage('custom', gymName)
  );
  const [messageTouched, setMessageTouched] = useState(false);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const [testModalOpen, setTestModalOpen] = useState(false);
  const [testEmail, setTestEmail] = useState(defaultTestEmail ?? '');
  const [testPhone, setTestPhone] = useState('');
  const [sendingTest, setSendingTest] = useState(false);

  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [activeQueueBroadcastId, setActiveQueueBroadcastId] = useState<
    string | null
  >(null);
  const [openingWaClientId, setOpeningWaClientId] = useState<string | null>(
    null
  );

  const activeQueueBroadcast = useMemo(
    () => broadcasts.find((b) => b.id === activeQueueBroadcastId) ?? null,
    [broadcasts, activeQueueBroadcastId]
  );

  function handleMessageTypeChange(nextType: BroadcastMessageType) {
    setMessageType(nextType);
    if (!subjectTouched) {
      setSubject(getDefaultSubject(nextType, gymName));
    }
    if (!messageTouched) {
      setMessage(getDefaultMessage(nextType, gymName));
    }
  }

  const whatsappPreview = useMemo(() => {
    const body = message.trim() || '...';
    return buildBroadcastWhatsAppMessage('[Name]', messageType, body, gymName);
  }, [message, messageType, gymName]);

  function validateForm(): string | null {
    if (!whatsappChecked && !emailChecked) {
      return 'Select WhatsApp, Email, or both.';
    }
    if (emailChecked && subject.trim().length < 2) {
      return 'Enter an email subject.';
    }
    if (message.trim().length < 5) {
      return 'Enter a message of at least 5 characters.';
    }
    return null;
  }

  function handleOpenReview(event: React.FormEvent) {
    event.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      showToast({ variant: 'warning', title: validationError });
      return;
    }
    if (eligibleCount === 0) {
      showToast({
        variant: 'warning',
        title: 'No active members to message right now.',
      });
      return;
    }
    setReviewOpen(true);
  }

  async function handleConfirmSend() {
    setSending(true);
    try {
      const res = await fetch('/api/broadcasts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audience: 'active_only',
          messageType,
          channels: {
            whatsapp: whatsappChecked,
            email: emailChecked,
          },
          subject: subject.trim(),
          message: message.trim(),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        broadcast?: BroadcastRecord;
        eligibleCount?: number;
        error?: string;
      };

      if (!res.ok || !data.broadcast) {
        showToast({
          variant: 'error',
          title: "Couldn't send message",
          description: data.error || 'Please try again.',
        });
        setSending(false);
        return;
      }

      const saved = data.broadcast;
      setBroadcasts((prev) => [saved, ...prev]);
      if (typeof data.eligibleCount === 'number') {
        setEligibleCount(data.eligibleCount);
      }
      setReviewOpen(false);
      setSending(false);

      showToast({
        variant: 'success',
        title: 'Message ready',
        description: `${saved.counts.targeted} active ${saved.counts.targeted === 1 ? 'member' : 'members'} included.`,
      });

      if (saved.channels.whatsapp && saved.counts.pending > 0) {
        setActiveQueueBroadcastId(saved.id);
      }
    } catch {
      showToast({
        variant: 'error',
        title: "Couldn't send message",
        description: 'Check your connection and try again.',
      });
      setSending(false);
    }
  }

  async function handleSendTest(event: React.FormEvent) {
    event.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      showToast({ variant: 'warning', title: validationError });
      return;
    }

    setSendingTest(true);
    try {
      const res = await fetch('/api/broadcasts/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageType,
          channels: {
            whatsapp: whatsappChecked,
            email: emailChecked,
          },
          subject: subject.trim(),
          message: message.trim(),
          testEmail: testEmail.trim(),
          testPhone: testPhone.trim(),
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        emailSentTo?: string | null;
        whatsappUrl?: string | null;
        error?: string;
      };

      if (!res.ok) {
        showToast({
          variant: 'error',
          title: "Couldn't send test",
          description: data.error || 'Please try again.',
        });
        setSendingTest(false);
        return;
      }

      if (data.whatsappUrl) {
        window.open(data.whatsappUrl, '_blank', 'noopener,noreferrer');
      }

      showToast({
        variant: 'success',
        title: 'Test message sent',
        description: data.emailSentTo
          ? `Sent to ${data.emailSentTo}`
          : 'WhatsApp test opened.',
      });
      setTestModalOpen(false);
    } catch {
      showToast({
        variant: 'error',
        title: "Couldn't send test",
        description: 'Check your connection and try again.',
      });
    } finally {
      setSendingTest(false);
    }
  }

  async function handleRetryBroadcast(broadcastId: string) {
    setRetryingId(broadcastId);
    try {
      const res = await fetch(
        `/api/broadcasts/${encodeURIComponent(broadcastId)}/retry`,
        { method: 'POST' }
      );
      const data = (await res.json().catch(() => ({}))) as {
        broadcast?: BroadcastRecord;
        error?: string;
      };

      if (!res.ok || !data.broadcast) {
        showToast({
          variant: 'error',
          title: "Couldn't retry message",
          description: data.error || 'Please try again.',
        });
        return;
      }

      const updated = data.broadcast;
      setBroadcasts((prev) =>
        prev.map((b) => (b.id === updated.id ? updated : b))
      );
      showToast({
        variant: 'success',
        title: 'Retry complete',
        description: `Delivered: ${updated.counts.delivered} · Skipped: ${updated.counts.skipped} · Failed: ${updated.counts.failed}`,
      });
    } catch {
      showToast({
        variant: 'error',
        title: "Couldn't retry message",
        description: 'Check your connection and try again.',
      });
    } finally {
      setRetryingId(null);
    }
  }

  async function handleOpenWhatsAppRecipient(
    broadcastId: string,
    clientId: string
  ) {
    setOpeningWaClientId(clientId);
    try {
      const res = await fetch(
        `/api/broadcasts/${encodeURIComponent(broadcastId)}/whatsapp`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ clientId }),
        }
      );

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        skipped?: boolean;
        reason?: string;
        whatsappUrl?: string;
        broadcast?: BroadcastRecord;
        error?: string;
      };

      if (data.broadcast) {
        const updated = data.broadcast;
        setBroadcasts((prev) =>
          prev.map((b) => (b.id === updated.id ? updated : b))
        );
      }

      if (data.skipped) {
        showToast({
          variant: 'warning',
          title: 'Member skipped',
          description: data.reason || 'Membership is no longer active.',
        });
        return;
      }

      if (!res.ok || !data.whatsappUrl) {
        showToast({
          variant: 'error',
          title: "Couldn't open WhatsApp",
          description: data.error || 'Please try again.',
        });
        return;
      }

      window.open(data.whatsappUrl, '_blank', 'noopener,noreferrer');
    } catch {
      showToast({
        variant: 'error',
        title: "Couldn't open WhatsApp",
        description: 'Check your connection and try again.',
      });
    } finally {
      setOpeningWaClientId(null);
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold tracking-tight text-white">
        Send a message
      </h1>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Compose Card */}
        <form
          onSubmit={handleOpenReview}
          className="glass-card flex flex-col justify-between p-6 lg:col-span-7"
          noValidate
        >
          <div className="space-y-5">
            {/* Audience — locked to Active members only */}
            <div>
              <h2 className="text-sm font-semibold text-white">Send to</h2>
              <div className="mt-2.5 flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-500/15 px-3.5 py-1 text-xs font-medium text-emerald-300">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  Active members only ({eligibleCount})
                </span>
                <span className="text-xs text-slate-400">
                  Expired and upcoming memberships are not included.
                </span>
              </div>
            </div>

            {/* Message type */}
            <div>
              <h2 className="text-sm font-semibold text-white">Message type</h2>
              <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleMessageTypeChange('custom')}
                  className={`px-4 py-2 text-xs font-medium transition ${
                    messageType === 'custom' ? 'btn-primary' : 'btn-glass'
                  }`}
                >
                  Custom message
                </button>
                <button
                  type="button"
                  onClick={() => handleMessageTypeChange('holiday')}
                  className={`px-4 py-2 text-xs font-medium transition ${
                    messageType === 'holiday' ? 'btn-primary' : 'btn-glass'
                  }`}
                >
                  Holiday / closure
                </button>
              </div>
            </div>

            {/* Channels */}
            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-200 select-none">
                <input
                  type="checkbox"
                  checked={whatsappChecked}
                  onChange={(e) => setWhatsappChecked(e.target.checked)}
                  className="h-4 w-4 rounded border-white/25 bg-slate-900 accent-[#7aeacf]"
                />
                <span>WhatsApp</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-200 select-none">
                <input
                  type="checkbox"
                  checked={emailChecked}
                  onChange={(e) => setEmailChecked(e.target.checked)}
                  className="h-4 w-4 rounded border-white/25 bg-slate-900 accent-[#7aeacf]"
                />
                <span>Email</span>
              </label>
            </div>

            {/* Email subject */}
            <div>
              <label
                htmlFor="broadcast-subject"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Email subject
              </label>
              <input
                id="broadcast-subject"
                type="text"
                disabled={!emailChecked}
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value);
                  setSubjectTouched(true);
                }}
                placeholder={`An update from ${gymName}`}
                className="glass-input px-3.5 py-2.5 text-sm disabled:opacity-50"
              />
            </div>

            {/* Message */}
            <div>
              <label
                htmlFor="broadcast-message"
                className="mb-1.5 block text-xs font-medium text-slate-300"
              >
                Message
              </label>
              <textarea
                id="broadcast-message"
                rows={4}
                value={message}
                onChange={(e) => {
                  setMessage(e.target.value);
                  setMessageTouched(true);
                }}
                placeholder="Write a short message for your active members..."
                className="glass-input min-h-[116px] resize-y px-3.5 py-2.5 text-sm leading-relaxed"
              />
              <p className="mt-1.5 text-xs text-slate-400">
                Keep it to one paragraph so it works on WhatsApp.
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setTestModalOpen(true)}
              className="btn-glass px-4 py-2.5 text-xs font-medium sm:text-sm"
            >
              Send test to me
            </button>

            <button
              type="submit"
              className="btn-primary px-5 py-2.5 text-xs sm:text-sm"
            >
              Review and send
            </button>
          </div>
        </form>

        {/* Right Column: Preview + Recent broadcasts */}
        <div className="space-y-5 lg:col-span-5">
          {/* WhatsApp preview */}
          <section className="glass-card p-5 sm:p-6">
            <h2 className="text-base font-semibold text-white">
              WhatsApp preview
            </h2>
            <div className="mt-3.5 rounded-xl border border-emerald-400/20 bg-emerald-950/55 p-4 text-sm leading-relaxed text-emerald-50">
              {whatsappPreview}
            </div>
          </section>

          {/* Recent broadcasts */}
          <section className="glass-card p-5 sm:p-6">
            <h2 className="text-base font-semibold text-white">
              Recent broadcasts
            </h2>

            {broadcasts.length === 0 ? (
              <p className="mt-3 text-xs leading-relaxed text-slate-400">
                No messages sent yet. Sent, delivered and failed counts appear
                here.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {broadcasts.slice(0, 6).map((b) => (
                  <li
                    key={b.id}
                    className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-white">
                        {b.messageType === 'holiday'
                          ? 'Holiday / closure'
                          : 'Custom message'}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {formatISTTimestamp(b.createdAt)}
                      </span>
                    </div>

                    <p className="mt-1 line-clamp-2 text-slate-300">
                      {b.message}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="rounded-full border border-white/12 bg-white/6 px-2 py-0.5 text-slate-200">
                        Sent {b.counts.sent}
                      </span>
                      <span className="rounded-full border border-emerald-400/25 bg-emerald-500/12 px-2 py-0.5 text-emerald-300">
                        Delivered {b.counts.delivered}
                      </span>
                      {b.counts.pending > 0 ? (
                        <span className="rounded-full border border-amber-400/25 bg-amber-500/12 px-2 py-0.5 text-amber-200">
                          WhatsApp pending {b.counts.pending}
                        </span>
                      ) : null}
                      {b.counts.skipped > 0 ? (
                        <span className="rounded-full border border-slate-400/25 bg-white/6 px-2 py-0.5 text-slate-300">
                          Skipped {b.counts.skipped}
                        </span>
                      ) : null}
                      {b.counts.failed > 0 ? (
                        <span className="rounded-full border border-rose-400/30 bg-rose-500/12 px-2 py-0.5 text-rose-300">
                          Failed {b.counts.failed}
                        </span>
                      ) : null}
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {b.channels.whatsapp ? (
                        <button
                          type="button"
                          onClick={() => setActiveQueueBroadcastId(b.id)}
                          className="btn-glass inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium"
                        >
                          <MessageCircle className="h-3 w-3 text-emerald-300" />
                          WhatsApp list
                        </button>
                      ) : null}

                      {b.counts.failed > 0 ? (
                        <button
                          type="button"
                          disabled={retryingId === b.id}
                          onClick={() => void handleRetryBroadcast(b.id)}
                          className="btn-glass inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium"
                        >
                          <RefreshCw
                            className={`h-3 w-3 text-teal-300 ${
                              retryingId === b.id ? 'animate-spin' : ''
                            }`}
                          />
                          {retryingId === b.id ? 'Retrying...' : 'Retry failed'}
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Review and Send Modal */}
      {reviewOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => !sending && setReviewOpen(false)}
        >
          <div
            className="glass-card w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">
                Review and send
              </h3>
              <button
                type="button"
                disabled={sending}
                onClick={() => setReviewOpen(false)}
                aria-label="Close dialog"
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-300">
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                <span>Audience</span>
                <span className="font-semibold text-emerald-300">
                  Active members only ({eligibleCount})
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                <span>Message type</span>
                <span className="font-medium text-white">
                  {messageType === 'holiday'
                    ? 'Holiday / closure'
                    : 'Custom message'}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
                <span>Channels</span>
                <span className="font-medium text-white">
                  {[
                    whatsappChecked ? 'WhatsApp' : null,
                    emailChecked ? 'Email' : null,
                  ]
                    .filter(Boolean)
                    .join(' & ')}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Active status, consent, and opt-out are checked again right
                before each message is sent. Anyone who has expired is skipped.
              </p>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={sending}
                onClick={() => setReviewOpen(false)}
                className="btn-glass px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => void handleConfirmSend()}
                className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Send className="h-3.5 w-3.5" />
                {sending ? 'Sending...' : 'Send message'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Send Test To Me Modal */}
      {testModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => !sendingTest && setTestModalOpen(false)}
        >
          <form
            onSubmit={handleSendTest}
            className="glass-card w-full max-w-md p-6"
            onClick={(e) => e.stopPropagation()}
            noValidate
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">
                Send test to me
              </h3>
              <button
                type="button"
                disabled={sendingTest}
                onClick={() => setTestModalOpen(false)}
                aria-label="Close test dialog"
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              {emailChecked ? (
                <div>
                  <label
                    htmlFor="test-email-input"
                    className="mb-1.5 block text-xs font-medium text-slate-300"
                  >
                    Your email
                  </label>
                  <input
                    id="test-email-input"
                    type="email"
                    value={testEmail}
                    onChange={(e) => setTestEmail(e.target.value)}
                    placeholder="manager@example.com"
                    className="glass-input px-3.5 py-2 text-sm"
                  />
                </div>
              ) : null}

              {whatsappChecked ? (
                <div>
                  <label
                    htmlFor="test-phone-input"
                    className="mb-1.5 block text-xs font-medium text-slate-300"
                  >
                    Your WhatsApp number (optional)
                  </label>
                  <input
                    id="test-phone-input"
                    type="tel"
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value)}
                    placeholder="+91 98201 45110"
                    className="glass-input px-3.5 py-2 text-sm"
                  />
                </div>
              ) : null}
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={sendingTest}
                onClick={() => setTestModalOpen(false)}
                className="btn-glass px-4 py-2 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={sendingTest}
                className="btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs"
              >
                <Mail className="h-3.5 w-3.5" />
                {sendingTest ? 'Sending...' : 'Send test'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* WhatsApp Send Queue Modal */}
      {activeQueueBroadcast ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveQueueBroadcastId(null)}
        >
          <div
            className="glass-card flex max-h-[80dvh] w-full max-w-lg flex-col p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white">
                  WhatsApp active members ({activeQueueBroadcast.recipients.length})
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Active status is checked again each time you open WhatsApp.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveQueueBroadcastId(null)}
                aria-label="Close WhatsApp list"
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="glass-scroll mt-4 flex-1 space-y-2.5 overflow-y-auto pr-1">
              {activeQueueBroadcast.recipients.map((rec) => {
                const isSkipped = rec.whatsappStatus === 'skipped';
                const isDone = rec.whatsappStatus === 'delivered';
                return (
                  <div
                    key={rec.clientId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-white">
                        {rec.fullName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {rec.phone}
                        {rec.skipReason ? ` · ${rec.skipReason}` : ''}
                      </div>
                    </div>

                    {isSkipped ? (
                      <span className="rounded-full border border-rose-400/30 bg-rose-500/12 px-2.5 py-1 text-[11px] text-rose-300">
                        Skipped
                      </span>
                    ) : isDone ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/12 px-2.5 py-1 text-[11px] text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Opened
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={openingWaClientId === rec.clientId}
                        onClick={() =>
                          void handleOpenWhatsAppRecipient(
                            activeQueueBroadcast.id,
                            rec.clientId
                          )
                        }
                        className="btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px]"
                      >
                        <MessageCircle className="h-3 w-3" />
                        {openingWaClientId === rec.clientId
                          ? 'Checking...'
                          : 'Send WhatsApp'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
