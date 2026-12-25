import { NextRequest, NextResponse } from 'next/server';
import { createSessionCookieAttributes } from '@/lib/auth/session';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const response = NextResponse.json({ ok: true });
  const cookieAttrs = createSessionCookieAttributes(request, 0);

  response.cookies.set(cookieAttrs.name, '', {
    httpOnly: cookieAttrs.httpOnly,
    sameSite: cookieAttrs.sameSite,
    secure: cookieAttrs.secure,
    path: cookieAttrs.path,
    maxAge: 0,
  });

  return response;
}
