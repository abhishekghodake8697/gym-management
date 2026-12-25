import { NextResponse } from 'next/server';
import { requireApiSession } from '@/lib/auth/server-guard';

export const dynamic = 'force-dynamic';

export async function GET() {
  const result = await requireApiSession({ allowDuringPasswordChange: true });
  if (result.errorResponse) {
    return result.errorResponse;
  }

  return NextResponse.json(
    {
      authenticated: true,
      username: result.session.sub,
      role: result.auth.role,
      displayName: result.auth.displayName,
      mustChangePassword: result.auth.mustChangePassword,
      permissions: result.auth.permissions,
      expiresAt: result.session.exp,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
