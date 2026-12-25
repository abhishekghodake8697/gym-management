'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { useToast } from '@/components/layout/ToastProvider';
import {
  calculatePlanEndDate,
  formatINR,
  getTodayIST,
} from '@/lib/dates/ist';
import {
  DEFAULT_PLAN_FEES,
  GENDER_OPTIONS,
  PAYMENT_MODE_OPTIONS,
  PLAN_OPTIONS,
} from '@/lib/domain/constants';
import { normalizeIndianPhone } from '@/lib/domain/phone';
import {
  clientPayloadSchema,
  extractZodFieldErrors,
} from '@/lib/domain/schemas';
import type {
  ClientWithStatus,
  Gender,
  MembershipPlan,
  PaymentMode,
} from '@/lib/domain/types';

interface ClientFormProps {
  mode: 'create' | 'edit';
  initialClient?: ClientWithStatus;
  initialTodayIST?: string;
  onSaved?: (client: ClientWithStatus) => void;
  onCancel?: () => void;
}

interface DuplicatePhoneMatch {
  id: string;
  fullName: string;
  phone: string;
  endDate: string;
}

export function ClientForm({
  mode,
  initialClient,
  initialTodayIST,
  onSaved,
  onCancel,
}: ClientFormProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const todayIST = initialTodayIST || getTodayIST();

  const defaultPlan: MembershipPlan = initialClient?.plan ?? 'Monthly';
  const defaultStart = initialClient?.startDate ?? todayIST;
  const defaultEnd =
    initialClient?.endDate ?? calculatePlanEndDate(defaultStart, defaultPlan);

  const [fullName, setFullName] = useState(initialClient?.fullName ?? '');
  const [phone, setPhone] = useState(initialClient?.phone ?? '+91 ');
  const [email, setEmail] = useState(initialClient?.email ?? '');
  const [gender, setGender] = useState<Gender | ''>(
    initialClient?.gender ?? ''
  );
  const [dateOfBirth, setDateOfBirth] = useState(
    initialClient?.dateOfBirth ?? ''
  );
  const [emergencyContact, setEmergencyContact] = useState(
    initialClient?.emergencyContact ?? ''
  );
  const [address, setAddress] = useState(initialClient?.address ?? '');

  const [joinDate, setJoinDate] = useState(
    initialClient?.joinDate ?? todayIST
  );
  const [plan, setPlan] = useState<MembershipPlan>(defaultPlan);
  const [startDate, setStartDate] = useState(defaultStart);
  const [endDate, setEndDate] = useState(defaultEnd);
  const [endDateManual, setEndDateManual] = useState(mode === 'edit');

  const [fee, setFee] = useState<string>(
    initialClient ? String(initialClient.fee) : String(DEFAULT_PLAN_FEES.Monthly)
  );
  const [amountPaid, setAmountPaid] = useState<string>(
    initialClient
      ? String(initialClient.amountPaid)
      : String(DEFAULT_PLAN_FEES.Monthly)
  );
  const [feeTouched, setFeeTouched] = useState(mode === 'edit');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(
    initialClient?.paymentMode ?? 'UPI'
  );
  const [notes, setNotes] = useState(initialClient?.notes ?? '');
  const [consentGiven, setConsentGiven] = useState<boolean>(
    initialClient?.consentGiven ?? false
  );

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [duplicateMatches, setDuplicateMatches] = useState<
    DuplicatePhoneMatch[]
  >([]);
  const phoneLookupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounced live duplicate phone check
  useEffect(() => {
    if (phoneLookupTimer.current) {
      clearTimeout(phoneLookupTimer.current);
    }

    const normalized = normalizeIndianPhone(phone);
    if (!normalized) {
      return;
    }

    let cancelled = false;
    phoneLookupTimer.current = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ checkPhone: normalized });
        if (mode === 'edit' && initialClient?.id) {
          params.set('excludeId', initialClient.id);
        }
        const res = await fetch(`/api/clients?${params.toString()}`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as { matches?: DuplicatePhoneMatch[] };
        if (!cancelled) {
          setDuplicateMatches(data.matches ?? []);
        }
      } catch {
        // Non-blocking warning lookup failure can be safely ignored
      }
    }, 350);

    return () => {
      cancelled = true;
      if (phoneLookupTimer.current) {
        clearTimeout(phoneLookupTimer.current);
      }
    };
  }, [phone, mode, initialClient?.id]);

  function recalcEndDateIfAuto(
    nextStart: string,
    nextPlan: MembershipPlan,
    manualOverride: boolean
  ) {
    if (!manualOverride && nextPlan !== 'Custom' && nextStart) {
      try {
        setEndDate(calculatePlanEndDate(nextStart, nextPlan));
      } catch {
        // Ignore partial invalid dates while editing
      }
    }
  }

  function handlePhoneChange(nextPhone: string) {
    setPhone(nextPhone);
    if (!normalizeIndianPhone(nextPhone)) {
      setDuplicateMatches([]);
    }
  }

  function handlePlanChange(nextPlan: MembershipPlan) {
    setPlan(nextPlan);
    setEndDateManual(false);
    recalcEndDateIfAuto(startDate, nextPlan, false);
    if (!feeTouched && mode === 'create') {
      const suggested = String(DEFAULT_PLAN_FEES[nextPlan]);
      setFee(suggested);
      setAmountPaid(suggested);
    }
  }

  function handleStartDateChange(nextStart: string) {
    setStartDate(nextStart);
    setEndDateManual(false);
    recalcEndDateIfAuto(nextStart, plan, false);
  }

  const parsedFee = Number(fee) || 0;
  const parsedPaid = Number(amountPaid) || 0;
  const balanceDue = Math.max(0, parsedFee - parsedPaid);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);

    const payload = {
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim(),
      gender,
      dateOfBirth: dateOfBirth.trim(),
      address: address.trim(),
      emergencyContact: emergencyContact.trim(),
      joinDate,
      plan,
      startDate,
      endDate,
      fee: fee === '' ? -1 : Number(fee),
      amountPaid: amountPaid === '' ? 0 : Number(amountPaid),
      paymentMode,
      notes: notes.trim(),
      consentGiven,
    };

    const parsed = clientPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      setFieldErrors(extractZodFieldErrors(parsed.error.issues));
      setFormError('Please review the highlighted fields before saving.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const endpoint =
        mode === 'create'
          ? '/api/clients'
          : `/api/clients/${encodeURIComponent(initialClient!.id)}`;
      const method = mode === 'create' ? 'POST' : 'PATCH';

      const response = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });

      const data = (await response.json().catch(() => ({}))) as {
        client?: ClientWithStatus;
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!response.ok || !data.client) {
        if (data.fieldErrors) {
          setFieldErrors(data.fieldErrors);
        }
        setFormError(data.error || 'Could not save client. Please try again.');
        showToast({
          variant: 'error',
          title: 'Save failed',
          description: data.error || 'Please check your input and try again.',
        });
        setSubmitting(false);
        return;
      }

      showToast({
        variant: 'success',
        title:
          mode === 'create'
            ? `${data.client.fullName} registered (${data.client.id})`
            : `Updated ${data.client.fullName}`,
        description:
          mode === 'create'
            ? 'Saved securely to your private GitHub repository.'
            : 'Profile and payment details updated.',
      });

      if (onSaved) {
        onSaved(data.client);
      } else {
        router.push(`/clients/${encodeURIComponent(data.client.id)}`);
        router.refresh();
      }
    } catch {
      setFormError(
        'Network error while saving to the server. No changes were lost—please try again.'
      );
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="glass-card p-6 sm:p-8" noValidate>
      {/* Section 1: Personal details */}
      <div>
        <h2 className="text-base font-semibold text-white">Personal details</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="client-fullName"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Full name <span className="text-teal-300">*</span>
            </label>
            <input
              id="client-fullName"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Priya Nair"
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.fullName ? 'glass-input-error' : ''
              }`}
            />
            {fieldErrors.fullName ? (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.fullName}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="client-phone"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Phone (+91) <span className="text-teal-300">*</span>
            </label>
            <input
              id="client-phone"
              type="tel"
              value={phone}
              onChange={(e) => handlePhoneChange(e.target.value)}
              placeholder="+91 98201 45110"
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.phone ? 'glass-input-error' : ''
              }`}
            />
            {fieldErrors.phone ? (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.phone}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="client-email"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Email
            </label>
            <input
              id="client-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.email ? 'glass-input-error' : ''
              }`}
            />
            {fieldErrors.email ? (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.email}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="client-gender"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Gender <span className="text-teal-300">*</span>
            </label>
            <select
              id="client-gender"
              value={gender}
              onChange={(e) => setGender(e.target.value as Gender)}
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.gender ? 'glass-input-error' : ''
              }`}
            >
              <option value="" disabled>
                Select
              </option>
              {GENDER_OPTIONS.map((opt) => (
                <option key={opt} value={opt} className="bg-slate-900">
                  {opt}
                </option>
              ))}
            </select>
            {fieldErrors.gender ? (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.gender}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="client-dob"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Date of birth
            </label>
            <input
              id="client-dob"
              type="date"
              value={dateOfBirth}
              max={todayIST}
              onChange={(e) => setDateOfBirth(e.target.value)}
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.dateOfBirth ? 'glass-input-error' : ''
              }`}
            />
            {fieldErrors.dateOfBirth ? (
              <p className="mt-1 text-xs text-rose-300">
                {fieldErrors.dateOfBirth}
              </p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="client-emergency"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Emergency contact
            </label>
            <input
              id="client-emergency"
              type="text"
              value={emergencyContact}
              onChange={(e) => setEmergencyContact(e.target.value)}
              placeholder="Name & phone"
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.emergencyContact ? 'glass-input-error' : ''
              }`}
            />
            {fieldErrors.emergencyContact ? (
              <p className="mt-1 text-xs text-rose-300">
                {fieldErrors.emergencyContact}
              </p>
            ) : null}
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="client-address"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Address
            </label>
            <input
              id="client-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Flat / Street / Locality"
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.address ? 'glass-input-error' : ''
              }`}
            />
            {fieldErrors.address ? (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.address}</p>
            ) : null}
          </div>
        </div>

        {/* Non-blocking duplicate phone warning */}
        {duplicateMatches.length > 0 ? (
          <div
            role="status"
            className="mt-4 flex flex-col gap-2 rounded-xl border border-amber-400/35 bg-amber-500/12 px-4 py-3 text-xs text-amber-100 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <div>
                <p className="font-semibold text-amber-200">
                  Duplicate phone number detected
                </p>
                <p className="mt-0.5 text-amber-100/85">
                  Already registered to{' '}
                  {duplicateMatches.map((m, idx) => (
                    <span key={m.id}>
                      {idx > 0 ? ', ' : ''}
                      <Link
                        href={`/clients/${encodeURIComponent(m.id)}`}
                        className="underline decoration-amber-300/60 underline-offset-2 hover:text-white"
                      >
                        {m.fullName} ({m.id})
                      </Link>
                    </span>
                  ))}
                  . You can open their profile to renew, or continue if this is a family member.
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      {/* Section 2: Membership and payment */}
      <div className="mt-7 border-t border-white/10 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-white">
            Membership and payment
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
            <Info className="h-3.5 w-3.5 text-teal-300/80" />
            Dates calculated in Asia/Kolkata (IST)
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label
              htmlFor="client-plan"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Plan <span className="text-teal-300">*</span>
            </label>
            <select
              id="client-plan"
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

          <div>
            <label
              htmlFor="client-joinDate"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Join date <span className="text-teal-300">*</span>
            </label>
            <input
              id="client-joinDate"
              type="date"
              value={joinDate}
              onChange={(e) => setJoinDate(e.target.value)}
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.joinDate ? 'glass-input-error' : ''
              }`}
            />
            {fieldErrors.joinDate ? (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.joinDate}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="client-startDate"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Start date <span className="text-teal-300">*</span>
            </label>
            <input
              id="client-startDate"
              type="date"
              value={startDate}
              onChange={(e) => handleStartDateChange(e.target.value)}
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.startDate ? 'glass-input-error' : ''
              }`}
            />
            {fieldErrors.startDate ? (
              <p className="mt-1 text-xs text-rose-300">
                {fieldErrors.startDate}
              </p>
            ) : null}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="client-endDate"
                className="text-xs font-medium text-slate-300"
              >
                End date <span className="text-teal-300">*</span>
              </label>
              {endDateManual && plan !== 'Custom' ? (
                <button
                  type="button"
                  onClick={() => {
                    setEndDateManual(false);
                    recalcEndDateIfAuto(startDate, plan, false);
                  }}
                  className="text-[11px] text-teal-300 hover:underline"
                >
                  Auto-calc
                </button>
              ) : null}
            </div>
            <input
              id="client-endDate"
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setEndDateManual(true);
              }}
              className={`glass-input px-3.5 py-2.5 text-sm ${
                fieldErrors.endDate ? 'glass-input-error' : ''
              }`}
            />
            {fieldErrors.endDate ? (
              <p className="mt-1 text-xs text-rose-300">{fieldErrors.endDate}</p>
            ) : null}
          </div>

          <div>
            <label
              htmlFor="client-fee"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Fee (₹) <span className="text-teal-300">*</span>
            </label>
            <input
              id="client-fee"
              type="number"
              min={0}
              step={1}
              value={fee}
              onChange={(e) => {
                setFee(e.target.value);
                setFeeTouched(true);
              }}
              placeholder="1800"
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
              htmlFor="client-amountPaid"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Amount paid (₹) <span className="text-teal-300">*</span>
            </label>
            <input
              id="client-amountPaid"
              type="number"
              min={0}
              step={1}
              value={amountPaid}
              onChange={(e) => setAmountPaid(e.target.value)}
              placeholder="1800"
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

          <div>
            <label
              htmlFor="client-paymentMode"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Payment mode <span className="text-teal-300">*</span>
            </label>
            <select
              id="client-paymentMode"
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

          <div className="flex flex-col justify-end">
            <span className="mb-1.5 block text-xs font-medium text-slate-300">
              Balance due
            </span>
            <div
              className={`flex h-[42px] items-center justify-between rounded-xl border px-3.5 text-sm font-semibold ${
                balanceDue > 0
                  ? 'border-amber-400/30 bg-amber-500/12 text-amber-200'
                  : 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
              }`}
            >
              <span>{formatINR(balanceDue)}</span>
              <span className="text-[11px] font-normal opacity-80">
                {balanceDue > 0 ? 'Pending' : 'Paid in full'}
              </span>
            </div>
          </div>

          <div className="sm:col-span-2 lg:col-span-4">
            <label
              htmlFor="client-notes"
              className="mb-1.5 block text-xs font-medium text-slate-300"
            >
              Notes
            </label>
            <input
              id="client-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Preferred batch timing, trainer notes, or balance promise..."
              className="glass-input px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Consent checkbox */}
      <div className="mt-6">
        <label className="inline-flex cursor-pointer items-center gap-3 text-sm text-slate-200 select-none">
          <input
            type="checkbox"
            checked={consentGiven}
            onChange={(e) => setConsentGiven(e.target.checked)}
            className="h-4 w-4 rounded border-white/25 bg-slate-900 accent-teal-300"
          />
          <span>Client agrees to data storage and renewal reminders</span>
        </label>
        {fieldErrors.consentGiven ? (
          <p className="mt-1.5 text-xs text-rose-300">
            {fieldErrors.consentGiven}
          </p>
        ) : null}
      </div>

      {formError ? (
        <div
          role="alert"
          className="mt-5 rounded-xl border border-rose-400/35 bg-rose-500/12 px-4 py-3 text-sm text-rose-200"
        >
          {formError}
        </div>
      ) : null}

      {/* Actions */}
      <div className="mt-6 flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          disabled={submitting}
          onClick={() => {
            if (onCancel) {
              onCancel();
            } else {
              router.back();
            }
          }}
          className="btn-glass px-5 py-2.5 text-sm font-medium"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-sm"
        >
          <CheckCircle2 className="h-4 w-4" />
          {submitting
            ? mode === 'create'
              ? 'Registering...'
              : 'Saving...'
            : mode === 'create'
            ? 'Register client'
            : 'Save changes'}
        </button>
      </div>
    </form>
  );
}
