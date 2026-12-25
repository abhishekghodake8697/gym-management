import { NextRequest, NextResponse } from 'next/server';
import { createSysAdminCookieAttributes } from '@/lib/auth/sys-admin';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const response = NextResponse.json({ ok: true });
  const cookieAttrs = createSysAdminCookieAttributes(request, true);
  response.cookies.set(cookieAttrs.name, '', cookieAttrs);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
