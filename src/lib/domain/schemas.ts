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

export const sysAdminLoginSchema = z.object({
  key: z.string().min(1, 'Enter your super-admin key.'),
});

export const floorManagerUsernameSchema = z
  .string()
  .trim()
  .transform((val) => val.replace(/^@+/, '').toLowerCase())
  .refine(
    (val) => val.length >= 3 && val.length <= 32,
    'Username must be between 3 and 32 characters.'
  )
  .refine(
    (val) => /^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$/.test(val),
    'Username may only contain letters, numbers, dots, underscores, or hyphens, and must start and end with a letter or number.'
  );

export const createFloorManagerSchema = z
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
    username: floorManagerUsernameSchema,
    temporaryPassword: z
      .string()
      .min(8, 'Temporary password must be at least 8 characters.')
      .max(100, 'Password cannot exceed 100 characters.'),
    confirmPassword: z
      .string()
      .min(1, 'Confirm the temporary password.'),
  })
  .superRefine((data, ctx) => {
    if (data.temporaryPassword !== data.confirmPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'Passwords do not match.',
      });
    }
  });

export const updateFloorManagerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(100, 'Full name cannot exceed 100 characters.')
      .optional(),
    phone: z
      .string()
      .trim()
      .refine(
        (val) => normalizeIndianPhone(val) !== null,
        'Enter a valid 10-digit Indian phone number (+91).'
      )
      .optional(),
    username: floorManagerUsernameSchema.optional(),
    status: z.enum(['active', 'disabled']).optional(),
    resetPassword: z
      .string()
      .max(100, 'Password cannot exceed 100 characters.')
      .optional(),
    confirmResetPassword: z
      .string()
      .max(100, 'Password cannot exceed 100 characters.')
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasReset = Boolean(data.resetPassword && data.resetPassword.length > 0);
    if (hasReset) {
      if ((data.resetPassword?.length ?? 0) < 8) {
        ctx.addIssue({
          code: 'custom',
          path: ['resetPassword'],
          message: 'New temporary password must be at least 8 characters.',
        });
      }
      if (data.resetPassword !== (data.confirmResetPassword ?? '')) {
        ctx.addIssue({
          code: 'custom',
          path: ['confirmResetPassword'],
          message: 'Passwords do not match.',
        });
      }
    } else if (data.confirmResetPassword && data.confirmResetPassword.length > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['resetPassword'],
        message: 'Enter a new temporary password.',
      });
    }

    const hasAnyChange =
      data.fullName !== undefined ||
      data.phone !== undefined ||
      data.username !== undefined ||
      data.status !== undefined ||
      hasReset;

    if (!hasAnyChange) {
      ctx.addIssue({
        code: 'custom',
        message: 'Provide at least one field to update.',
      });
    }
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, 'Enter your current temporary password.'),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters.')
      .max(100, 'Password cannot exceed 100 characters.'),
    confirmPassword: z.string().min(1, 'Confirm your new password.'),
  })
  .superRefine((data, ctx) => {
    if (data.newPassword !== data.confirmPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['confirmPassword'],
        message: 'New passwords do not match.',
      });
    }
    if (data.currentPassword && data.newPassword === data.currentPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPassword'],
        message: 'New password must differ from your temporary password.',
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
