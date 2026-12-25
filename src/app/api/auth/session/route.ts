import { NextResponse } from 'next/server';
import { requireApiSession } from '@/lib/auth/server-guard';

export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  return NextResponse.json(
    {
      authenticated: true,
      username: auth.session.sub,
      expiresAt: auth.session.exp,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
