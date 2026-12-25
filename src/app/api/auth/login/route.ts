import { NextRequest, NextResponse } from 'next/server';
import { AuthConfigError } from '@/lib/auth/config';
import { authenticateGymUser } from '@/lib/auth/password';
import {
  checkLoginRateLimit,
  getClientIp,
  recordFailedLogin,
  resetLoginRateLimit,
} from '@/lib/auth/rate-limit';
import {
  createSessionCookieAttributes,
  signSessionToken,
} from '@/lib/auth/session';
import { loginSchema } from '@/lib/domain/schemas';
import { logServerError } from '@/lib/server/error-log';

export const dynamic = 'force-dynamic';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Enter your username and password.',
        },
        { status: 400 }
      );
    }

    const { username, password } = parsed.data;
    const ip = getClientIp(request);

    const limit = checkLoginRateLimit(ip, username);
    if (!limit.allowed) {
      const minutes = Math.ceil(limit.retryAfterSeconds / 60);
      return NextResponse.json(
        {
          error: `Too many failed sign-in attempts. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(limit.retryAfterSeconds) },
        }
      );
    }

    const outcome = await authenticateGymUser(username, password);

    if (outcome.status === 'disabled') {
      await sleep(200);
      return NextResponse.json(
        {
          error:
            'This floor manager account is disabled. Contact the administrator.',
        },
        { status: 403 }
      );
    }

    if (outcome.status === 'invalid') {
      const status = recordFailedLogin(ip, username);
      await sleep(250);

      if (status.locked) {
        const minutes = Math.ceil(status.retryAfterSeconds / 60);
        return NextResponse.json(
          {
            error: `Too many failed sign-in attempts. Try again in ${minutes} minutes.`,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(status.retryAfterSeconds) },
          }
        );
      }

      return NextResponse.json(
        {
          error: `Incorrect username or password. ${status.remainingAttempts} ${status.remainingAttempts === 1 ? 'attempt' : 'attempts'} remaining.`,
        },
        { status: 401 }
      );
    }

    resetLoginRateLimit(ip, username);

    const signed =
      outcome.role === 'owner'
        ? await signSessionToken({
            sub: outcome.username,
            role: 'owner',
            mcp: false,
          })
        : await signSessionToken({
            sub: outcome.manager.username,
            role: 'floor_manager',
            uid: outcome.manager.id,
            sv: outcome.manager.sessionVersion,
            mcp: outcome.manager.mustChangePassword,
          });

    const mustChangePassword =
      outcome.role === 'floor_manager'
        ? outcome.manager.mustChangePassword
        : false;

    const loggedUsername =
      outcome.role === 'owner' ? outcome.username : outcome.manager.username;

    const response = NextResponse.json({
      ok: true,
      username: loggedUsername,
      role: outcome.role,
      mustChangePassword,
    });

    const cookieAttrs = createSessionCookieAttributes(request, false);
    response.cookies.set(cookieAttrs.name, signed.token, cookieAttrs);
    response.headers.set('Cache-Control', 'no-store');

    return response;
  } catch (err) {
    if (err instanceof AuthConfigError) {
      logServerError('Auth configuration error during login', err);
    } else {
      logServerError('Unexpected error during login', err);
    }
    return NextResponse.json(
      { error: "Couldn't sign in right now. Please try again." },
      { status: 500 }
    );
  }
}
