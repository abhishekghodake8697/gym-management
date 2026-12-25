import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/auth/config';
import {
  createSessionCookieAttributes,
  signSessionToken,
  verifySessionToken,
} from '@/lib/auth/session';

const PUBLIC_API_ROUTES = new Set(['/api/auth/login', '/api/auth/logout']);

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

export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  if (PUBLIC_API_ROUTES.has(pathname)) {
    return applyNoCacheHeaders(NextResponse.next());
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (pathname === '/login') {
    const response = NextResponse.next();
    if (token && !session) {
      clearSessionCookie(request, response);
    }
    return applyNoCacheHeaders(response);
  }

  if (!session) {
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

  const response = NextResponse.next();

  // Do not extend inactivity timeout on passive polling checks
  const isPassiveCheck =
    pathname === '/api/auth/session' && searchParams.get('passive') === '1';

  if (!isPassiveCheck) {
    const { token: refreshedToken } = await signSessionToken(session.sub);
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
