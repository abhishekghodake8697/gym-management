import { NextRequest, NextResponse } from 'next/server';
import {
  checkSysAdminRateLimit,
  getClientIp,
  recordFailedSysAdminLogin,
  resetSysAdminRateLimit,
} from '@/lib/auth/rate-limit';
import {
  createSysAdminCookieAttributes,
  signSysAdminSessionToken,
  SysAdminConfigError,
  verifySuperAdminKey,
} from '@/lib/auth/sys-admin';
import { sysAdminLoginSchema } from '@/lib/domain/schemas';
import { logServerError } from '@/lib/server/error-log';

export const dynamic = 'force-dynamic';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = sysAdminLoginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message || 'Enter your super-admin key.',
        },
        { status: 400 }
      );
    }

    const ip = getClientIp(request);
    const limit = checkSysAdminRateLimit(ip);
    if (!limit.allowed) {
      const minutes = Math.ceil(limit.retryAfterSeconds / 60);
      return NextResponse.json(
        {
          error: `Too many failed attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      );
    }

    const valid = verifySuperAdminKey(parsed.data.key);
    if (!valid) {
      const status = recordFailedSysAdminLogin(ip);
      await sleep(250);

      if (status.locked) {
        const minutes = Math.ceil(status.retryAfterSeconds / 60);
        return NextResponse.json(
          {
            error: `Too many failed attempts. Try again in ${minutes} minutes.`,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(status.retryAfterSeconds) },
          }
        );
      }

      return NextResponse.json(
        {
          error: `Invalid super-admin key. ${status.remainingAttempts} ${status.remainingAttempts === 1 ? 'attempt' : 'attempts'} remaining.`,
        },
        { status: 401 }
      );
    }

    resetSysAdminRateLimit(ip);
    const { token, expiresAt } = await signSysAdminSessionToken();

    const response = NextResponse.json({
      ok: true,
      expiresAt,
    });

    const cookieAttrs = createSysAdminCookieAttributes(request, false);
    response.cookies.set(cookieAttrs.name, token, cookieAttrs);
    response.headers.set('Cache-Control', 'no-store');

    return response;
  } catch (err) {
    if (err instanceof SysAdminConfigError) {
      logServerError('System admin auth configuration error', err);
      return NextResponse.json(
        { error: 'System admin access is not configured on the server.' },
        { status: 500 }
      );
    }
    logServerError('Unexpected error in POST /api/sys-admin/auth', err);
    return NextResponse.json(
      { error: "Couldn't verify key right now. Please try again." },
      { status: 500 }
    );
  }
}
