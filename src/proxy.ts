import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/auth/config';
import { resolveActiveGymAuth } from '@/lib/auth/server-guard';
import {
  createSessionCookieAttributes,
  signSessionToken,
} from '@/lib/auth/session';
import {
  createSysAdminCookieAttributes,
  SYS_ADMIN_COOKIE_NAME,
  verifySysAdminSessionToken,
} from '@/lib/auth/sys-admin';
import { logServerError } from '@/lib/server/error-log';

const PUBLIC_API_ROUTES = new Set([
  '/api/auth/login',
  '/api/auth/logout',
  '/api/sys-admin/auth',
  '/api/sys-admin/logout',
]);

const PASSWORD_CHANGE_ALLOWED_API = new Set([
  '/api/auth/change-password',
  '/api/auth/session',
  '/api/auth/logout',
]);

function applyNoCacheHeaders(response: NextResponse): NextResponse {
  response.headers.set(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, proxy-revalidate, private, max-age=0'
  );
  response.headers.set('Pragma', 'no-cache');
  response.headers.set('Expires', '0');
  return response;
}

function clearSessionCookie(request: NextRequest, response: NextResponse) {
  const attrs = createSessionCookieAttributes(request, true);
  response.cookies.set(attrs.name, '', attrs);
}

function clearSysAdminCookie(request: NextRequest, response: NextResponse) {
  const attrs = createSysAdminCookieAttributes(request, true);
  response.cookies.set(attrs.name, '', attrs);
}

export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  if (PUBLIC_API_ROUTES.has(pathname)) {
    return applyNoCacheHeaders(NextResponse.next());
  }

  // Dedicated isolation for System Admin Panel (/sys-admin-panel & /api/sys-admin/*)
  if (
    pathname === '/sys-admin-panel' ||
    pathname.startsWith('/sys-admin-panel/')
  ) {
    const adminToken = request.cookies.get(SYS_ADMIN_COOKIE_NAME)?.value;
    const adminSession = await verifySysAdminSessionToken(adminToken);
    const response = NextResponse.next();
    if (adminToken && !adminSession) {
      clearSysAdminCookie(request, response);
    }
    return applyNoCacheHeaders(response);
  }

  if (pathname.startsWith('/api/sys-admin/')) {
    const adminToken = request.cookies.get(SYS_ADMIN_COOKIE_NAME)?.value;
    const adminSession = await verifySysAdminSessionToken(adminToken);
    if (!adminSession) {
      const response = NextResponse.json(
        { error: 'Administrator authentication required.' },
        { status: 401 }
      );
      if (adminToken) {
        clearSysAdminCookie(request, response);
      }
      return applyNoCacheHeaders(response);
    }
    return applyNoCacheHeaders(NextResponse.next());
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  let resolved;
  try {
    resolved = await resolveActiveGymAuth(token);
  } catch (err) {
    logServerError('Proxy session verification failed', err);
    if (pathname.startsWith('/api/')) {
      return applyNoCacheHeaders(
        NextResponse.json(
          { error: 'Service temporarily unavailable. Please try again.' },
          { status: 503 }
        )
      );
    }
    resolved = { valid: false as const, hadToken: Boolean(token) };
  }

  if (pathname === '/login') {
    const response = NextResponse.next();
    if (token && !resolved.valid) {
      clearSessionCookie(request, response);
    }
    return applyNoCacheHeaders(response);
  }

  if (!resolved.valid) {
    if (pathname.startsWith('/api/')) {
      const response = NextResponse.json(
        { error: 'Please sign in to continue.' },
        { status: 401 }
      );
      if (token) clearSessionCookie(request, response);
      return applyNoCacheHeaders(response);
    }

    const loginUrl = new URL('/login', request.url);
    if (token) {
      loginUrl.searchParams.set('expired', '1');
    }
    const response = NextResponse.redirect(loginUrl);
    if (token) clearSessionCookie(request, response);
    return applyNoCacheHeaders(response);
  }

  const { auth } = resolved;

  // Enforce first-login / reset temporary password change
  if (auth.mustChangePassword) {
    const isAllowed =
      pathname === '/change-password' ||
      PASSWORD_CHANGE_ALLOWED_API.has(pathname);

    if (!isAllowed) {
      if (pathname.startsWith('/api/')) {
        return applyNoCacheHeaders(
          NextResponse.json(
            {
              error: 'You must change your temporary password before continuing.',
              code: 'PASSWORD_CHANGE_REQUIRED',
            },
            { status: 403 }
          )
        );
      }
      return applyNoCacheHeaders(
        NextResponse.redirect(new URL('/change-password', request.url))
      );
    }
  } else if (pathname === '/change-password') {
    return applyNoCacheHeaders(
      NextResponse.redirect(new URL('/', request.url))
    );
  }

  // Enforce server-side role restrictions for floor managers
  if (auth.role === 'floor_manager') {
    const isForbiddenApi =
      pathname.startsWith('/api/export') ||
      pathname.startsWith('/api/broadcasts') ||
      pathname === '/api/clients/sample' ||
      (request.method === 'DELETE' && pathname.startsWith('/api/clients/'));

    if (isForbiddenApi) {
      return applyNoCacheHeaders(
        NextResponse.json(
          { error: 'Only the gym owner has permission for this action.' },
          { status: 403 }
        )
      );
    }

    if (pathname === '/broadcast' || pathname.startsWith('/broadcast/')) {
      return applyNoCacheHeaders(
        NextResponse.redirect(new URL('/', request.url))
      );
    }
  }

  const response = NextResponse.next();

  // Do not extend inactivity timeout on passive polling checks
  const isPassiveCheck =
    pathname === '/api/auth/session' && searchParams.get('passive') === '1';

  if (!isPassiveCheck) {
    const { token: refreshedToken } = await signSessionToken({
      sub: auth.session.sub,
      role: auth.role,
      uid: auth.session.uid,
      sv: auth.session.sv,
      mcp: auth.mustChangePassword,
    });
    const attrs = createSessionCookieAttributes(request, false);
    response.cookies.set(attrs.name, refreshedToken, attrs);
  }

  return applyNoCacheHeaders(response);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
