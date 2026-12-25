'use client';

import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Info } from 'lucide-react';
import { useToast } from '@/components/layout/ToastProvider';
import {
  calculateRenewalDates,
  formatDisplayDate,
  formatINR,
  formatShortPeriod,
  getTodayIST,
} from '@/lib/dates/ist';
import {
  DEFAULT_PLAN_FEES,
  PAYMENT_MODE_OPTIONS,
  PLAN_OPTIONS,
} from '@/lib/domain/constants';
import { extractZodFieldErrors, renewClientSchema } from '@/lib/domain/schemas';
import type {
  ClientWithStatus,
  MembershipPlan,
  PaymentMode,
} from '@/lib/domain/types';

interface RenewFormCardProps {
  client: ClientWithStatus;
  todayIST?: string;
  onRenewed: (updated: ClientWithStatus) => void;
  onCancel?: () => void;
  compactTitle?: string;
}

export function RenewFormCard({
  client,
  todayIST: propTodayIST,
  onRenewed,
  onCancel,
  compactTitle = 'Renew membership',
}: RenewFormCardProps) {
  const { showToast } = useToast();
  const todayIST = propTodayIST || getTodayIST();

  const initialPlan: MembershipPlan = client.plan;
  const initialFee =
    client.plan === initialPlan && client.fee > 0
      ? client.fee
      : DEFAULT_PLAN_FEES[initialPlan];

  const [plan, setPlan] = useState<MembershipPlan>(initialPlan);
  const [fee, setFee] = useState<string>(String(initialFee));
  const [amountPaid, setAmountPaid] = useState<string>(String(initialFee));
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(
    client.paymentMode
  );
  const [customEndDate, setCustomEndDate] = useState<string>(() =>
    calculateRenewalDates(client.endDate, 'Custom', todayIST).endDate
  );
  const [notes, setNotes] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const preview = useMemo(() => {
    return calculateRenewalDates(
      client.endDate,
      plan,
      todayIST,
      plan === 'Custom' ? customEndDate : undefined
    );
  }, [client.endDate, plan, todayIST, customEndDate]);

  function handlePlanChange(nextPlan: MembershipPlan) {
    setPlan(nextPlan);
    const nextSuggested =
      nextPlan === client.plan && client.fee > 0
        ? client.fee
        : DEFAULT_PLAN_FEES[nextPlan];
    setFee(String(nextSuggested));
    setAmountPaid(String(nextSuggested));
    if (nextPlan === 'Custom') {
      setCustomEndDate(
        calculateRenewalDates(client.endDate, 'Custom', todayIST).endDate
      );
    }
  }

  const parsedFee = Number(fee) || 0;
  const parsedPaid = Number(amountPaid) || 0;
  const newBalance = Math.max(0, parsedFee - parsedPaid);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);

    const payload = {
      plan,
      fee: fee === '' ? -1 : Number(fee),
      amountPaid: amountPaid === '' ? 0 : Number(amountPaid),
      paymentMode,
      customEndDate: plan === 'Custom' ? customEndDate : undefined,
      notes: notes.trim() || undefined,
    };

    const parsed = renewClientSchema.safeParse(payload);
    if (!parsed.success) {
      setFieldErrors(extractZodFieldErrors(parsed.error.issues));
      setError(
        parsed.error.issues[0]?.message || 'Check renewal details and try again.'
      );
      return;
    }

    if (plan === 'Custom' && customEndDate < preview.startDate) {
      setFieldErrors({
        customEndDate: 'End date cannot be earlier than renewal start date.',
      });
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const res = await fetch(
        `/api/clients/${encodeURIComponent(client.id)}/renew`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(parsed.data),
        }
      );

      const data = (await res.json().catch(() => ({}))) as {
        client?: ClientWithStatus;
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!res.ok || !data.client) {
        if (data.fieldErrors) setFieldErrors(data.fieldErrors);
        const msg = data.error || 'Renewal failed. Please try again.';
        setError(msg);
        showToast({ variant: 'error', title: 'Renewal failed', description: msg });
        setSubmitting(false);
        return;
      }

      showToast({
        variant: 'success',
        title: `${data.client.fullName} renewed`,
        description: `New period: ${formatShortPeriod(data.client.startDate, data.client.endDate)}`,
      });
      setNotes('');
      setSubmitting(false);
      onRenewed(data.client);
    } catch {
      setError('Network error while renewing membership. Please try again.');
      setSubmitting(false);
    }
  }

  return (
    <div className="glass-card p-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-white">{compactTitle}</h2>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
            preview.extendedFromCurrent
              ? 'border-teal-400/25 bg-teal-400/12 text-teal-200'
              : 'border-amber-400/30 bg-amber-500/12 text-amber-200'
          }`}
        >
          {preview.extendedFromCurrent ? 'Extends active plan' : 'Starts today'}
        </span>
      </div>

      {client.balanceDue > 0 ? (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Previous cycle had {formatINR(client.balanceDue)} balance due.
          </span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-4 space-y-3.5" noValidate>
        <div>
          <label
            htmlFor={`renew-plan-${client.id}`}
            className="mb-1.5 block text-xs font-medium text-slate-300"
          >
            Plan
          </label>
          <select
            id={`renew-plan-${client.id}`}
            value={plan}
            onChange={(e) => handlePlanChange(e.target.value as MembershipPlan)}
            className="glass-input px-3.5 py-2.5 text-sm"
          >
            {PLAN_OPTIONS.map((opt) => (
              <option key={opt} value={opt} className="bg-slate-900">
                {opt}
              </option>
            ))}
          </select>
        </div>

        {plan === 'Custom' ? (
          <div>
            <label
              htmlFor={`renew-custom-end-${client.id}`}
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Custom end date
            </label>
            <input
              id={`renew-custom-end-${client.id}`}
              type="date"
              value={customEndDate}
              min={preview.startDate}
              onChange={(e) => setCustomEndDate(e.target.value)}
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.customEndDate ? 'glass-input-error' : ''
              }`}
            />
            {fieldErrors.customEndDate ? (
              <p className="mt-1 text-xs text-rose-300">
                {fieldErrors.customEndDate}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor={`renew-fee-${client.id}`}
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Fee (₹)
            </label>
            <input
              id={`renew-fee-${client.id}`}
              type="number"
              min={0}
              step={1}
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.fee ? 'glass-input-error' : ''
              }`}
            />
            {fieldErrors.fee ? (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.fee}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor={`renew-paid-${client.id}`}
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Amount paid (₹)
            </label>
            <input
              id={`renew-paid-${client.id}`}
              type="number"
              min={0}
              step={1}
              value={amountPaid}
              onChange={(e) => setAmountPaid(e.target.value)}
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.amountPaid ? 'glass-input-error' : ''
              }`}
            />
            {fieldErrors.amountPaid ? (
              <p className="mt-1 text-xs text-rose-300">
                {fieldErrors.amountPaid}
              </p>
            ) : null}
          </div>
        </div>

        <div>
          <label
            htmlFor={`renew-mode-${client.id}`}
            className="mb-1.5 block text-xs font-medium text-slate-300"
          >
            Payment mode
          </label>
          <select
            id={`renew-mode-${client.id}`}
            value={paymentMode}
            onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
            className="glass-input px-3.5 py-2.5 text-sm"
          >
            {PAYMENT_MODE_OPTIONS.map((opt) => (
              <option key={opt} value={opt} className="bg-slate-900">
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor={`renew-notes-${client.id}`}
            className="mb-1.5 block text-xs font-medium text-slate-300"
          >
            Note (optional)
          </label>
          <input
            id={`renew-notes-${client.id}`}
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Receipt ref or remarks"
            className="glass-input px-3.5 py-2 text-sm"
          />
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-slate-200">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-teal-300" />
            <span>
              New period:{' '}
              <strong className="text-white">
                {formatShortPeriod(preview.startDate, preview.endDate)}
              </strong>
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              {preview.extendedFromCurrent
                ? `Continues after ${formatDisplayDate(client.endDate)}`
                : `Restarted from ${formatDisplayDate(todayIST)}`}
            </span>
            {newBalance > 0 ? (
              <span className="text-amber-300">
                Balance: {formatINR(newBalance)}
              </span>
            ) : null}
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-400/35 bg-rose-500/12 px-3 py-2 text-xs text-rose-200"
          >
            {error}
          </div>
        ) : null}

        <div className="flex items-center gap-2.5 pt-1">
          {onCancel ? (
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              className="btn-glass flex-1 py-2.5 text-sm font-medium"
            >
              Cancel
            </button>
          ) : null}
          <button
            type="submit"
            disabled={submitting}
            className="btn-primary flex flex-1 items-center justify-center gap-2 py-2.5 text-sm"
          >
            <CheckCircle2 className="h-4 w-4" />
            {submitting ? 'Renewing...' : 'Renew'}
          </button>
        </div>
      </form>
    </div>
  );
}
