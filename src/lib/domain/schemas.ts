import { z } from 'zod';
import { isValidDateString } from '@/lib/dates/ist';
import {
  GENDER_OPTIONS,
  PAYMENT_MODE_OPTIONS,
  PLAN_OPTIONS,
} from '@/lib/domain/constants';
import { normalizeIndianPhone } from '@/lib/domain/phone';

const emailFormatSchema = z.email({
  message: 'Enter a valid email address.',
});

const optionalEmailSchema = z
  .string()
  .trim()
  .refine(
    (val) => val === '' || emailFormatSchema.safeParse(val).success,
    'Enter a valid email address or leave blank.'
  );

const requiredIstDateSchema = z
  .string()
  .trim()
  .refine(isValidDateString, 'Enter a valid date (YYYY-MM-DD).');

const optionalIstDateSchema = z
  .string()
  .trim()
  .refine(
    (val) => val === '' || isValidDateString(val),
    'Enter a valid date (YYYY-MM-DD) or leave blank.'
  );

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required.'),
  password: z.string().min(1, 'Password is required.'),
});

export const clientPayloadSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(100, 'Full name cannot exceed 100 characters.'),
    phone: z
      .string()
      .trim()
      .refine(
        (val) => normalizeIndianPhone(val) !== null,
        'Enter a valid 10-digit Indian phone number (+91).'
      ),
    email: optionalEmailSchema,
    gender: z.enum(GENDER_OPTIONS, {
      message: 'Select a gender option.',
    }),
    dateOfBirth: optionalIstDateSchema,
    address: z
      .string()
      .trim()
      .max(300, 'Address cannot exceed 300 characters.'),
    emergencyContact: z
      .string()
      .trim()
      .max(120, 'Emergency contact cannot exceed 120 characters.'),
    joinDate: requiredIstDateSchema,
    plan: z.enum(PLAN_OPTIONS, {
      message: 'Select a membership plan.',
    }),
    startDate: requiredIstDateSchema,
    endDate: requiredIstDateSchema,
    fee: z.coerce
      .number()
      .finite()
      .min(0, 'Fee cannot be negative.')
      .max(1000000, 'Fee amount looks too large.'),
    amountPaid: z.coerce
      .number()
      .finite()
      .min(0, 'Amount paid cannot be negative.')
      .max(1000000, 'Amount paid looks too large.'),
    paymentMode: z.enum(PAYMENT_MODE_OPTIONS, {
      message: 'Select a payment mode.',
    }),
    notes: z
      .string()
      .trim()
      .max(1000, 'Notes cannot exceed 1000 characters.'),
    consentGiven: z.boolean().refine((v) => v === true, {
      message:
        'Client must agree to data storage and renewal reminders before saving.',
    }),
    optedOut: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.endDate < data.startDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'End date cannot be earlier than start date.',
      });
    }
    if (data.amountPaid > data.fee) {
      ctx.addIssue({
        code: 'custom',
        path: ['amountPaid'],
        message: 'Amount paid cannot exceed the membership fee.',
      });
    }
  });

export const renewClientSchema = z
  .object({
    plan: z.enum(PLAN_OPTIONS, {
      message: 'Select a membership plan.',
    }),
    fee: z.coerce
      .number()
      .finite()
      .min(0, 'Fee cannot be negative.')
      .max(1000000, 'Fee amount looks too large.'),
    amountPaid: z.coerce
      .number()
      .finite()
      .min(0, 'Amount paid cannot be negative.')
      .max(1000000, 'Amount paid looks too large.'),
    paymentMode: z.enum(PAYMENT_MODE_OPTIONS, {
      message: 'Select a payment mode.',
    }),
    customEndDate: optionalIstDateSchema.optional(),
    notes: z
      .string()
      .trim()
      .max(500, 'Notes cannot exceed 500 characters.')
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.amountPaid > data.fee) {
      ctx.addIssue({
        code: 'custom',
        path: ['amountPaid'],
        message: 'Amount paid cannot exceed the renewal fee.',
      });
    }
    if (data.plan === 'Custom' && !data.customEndDate) {
      ctx.addIssue({
        code: 'custom',
        path: ['customEndDate'],
        message: 'Select an end date for a Custom renewal plan.',
      });
    }
  });

export const remindClientSchema = z.object({
  channel: z.enum(['WhatsApp', 'Email']),
});

export const broadcastCreateSchema = z
  .object({
    audience: z.literal('active_only', {
      message: 'Messages can only be sent to active members.',
    }),
    messageType: z.enum(['custom', 'holiday'], {
      message: 'Select a valid message type.',
    }),
    channels: z
      .object({
        whatsapp: z.boolean(),
        email: z.boolean(),
      })
      .refine((c) => c.whatsapp || c.email, {
        message: 'Select WhatsApp, Email, or both.',
      }),
    subject: z
      .string()
      .trim()
      .max(150, 'Email subject cannot exceed 150 characters.'),
    message: z
      .string()
      .trim()
      .min(5, 'Enter a message of at least 5 characters.')
      .max(1200, 'Keep the message under 1200 characters.'),
  })
  .superRefine((data, ctx) => {
    if (data.channels.email && data.subject.trim().length < 2) {
      ctx.addIssue({
        code: 'custom',
        path: ['subject'],
        message: 'Enter an email subject.',
      });
    }
  });

export const broadcastTestSchema = z
  .object({
    messageType: z.enum(['custom', 'holiday']),
    channels: z
      .object({
        whatsapp: z.boolean(),
        email: z.boolean(),
      })
      .refine((c) => c.whatsapp || c.email, {
        message: 'Select WhatsApp, Email, or both.',
      }),
    subject: z.string().trim().max(150),
    message: z
      .string()
      .trim()
      .min(5, 'Enter a message of at least 5 characters.')
      .max(1200),
    testEmail: optionalEmailSchema.optional(),
    testPhone: z.string().trim().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.channels.email && data.subject.trim().length < 2) {
      ctx.addIssue({
        code: 'custom',
        path: ['subject'],
        message: 'Enter an email subject.',
      });
    }
    if (
      data.channels.whatsapp &&
      data.testPhone &&
      data.testPhone.trim() !== '' &&
      normalizeIndianPhone(data.testPhone) === null
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['testPhone'],
        message: 'Enter a valid 10-digit Indian phone number (+91).',
      });
    }
  });

export function extractZodFieldErrors(
  issues: readonly { path: PropertyKey[]; message: string }[]
): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && !fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}
