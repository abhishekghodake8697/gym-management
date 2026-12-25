import { NextRequest, NextResponse } from 'next/server';
import { hashPassword, verifyPasswordHash } from '@/lib/auth/password';
import { requireApiSession } from '@/lib/auth/server-guard';
import {
  createSessionCookieAttributes,
  signSessionToken,
} from '@/lib/auth/session';
import { DomainError } from '@/lib/domain/clients-service';
import { applyFloorManagerPasswordChange } from '@/lib/domain/floor-managers-service';
import {
  changePasswordSchema,
  extractZodFieldErrors,
} from '@/lib/domain/schemas';
import { logServerError } from '@/lib/server/error-log';
import {
  mutateFloorManagerStore,
  readFloorManagerStore,
} from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const authResult = await requireApiSession({
    allowDuringPasswordChange: true,
  });
  if (authResult.errorResponse) {
    return authResult.errorResponse;
  }

  const { auth } = authResult;
  if (auth.role !== 'floor_manager' || !auth.session.uid) {
    return NextResponse.json(
      { error: 'Password updates here apply only to floor manager accounts.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const parsed = changePasswordSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Please check your password fields.',
          fieldErrors: extractZodFieldErrors(parsed.error.issues),
        },
        { status: 400 }
      );
    }

    const managerId = auth.session.uid;
    const { store } = await readFloorManagerStore();
    const manager = store.managers.find((m) => m.id === managerId);

    if (!manager || manager.status !== 'active') {
      return NextResponse.json(
        { error: 'Your account is no longer active.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const matchesCurrent = await verifyPasswordHash(
      parsed.data.currentPassword,
      manager.passwordHash
    );
    if (!matchesCurrent) {
      return NextResponse.json(
        {
          error: 'Current temporary password is incorrect.',
          fieldErrors: {
            currentPassword: 'Current temporary password is incorrect.',
          },
        },
        { status: 400 }
      );
    }

    const newHash = await hashPassword(parsed.data.newPassword);
    const { result: updatedManager } = await mutateFloorManagerStore(
      (latestStore) => {
        const updated = applyFloorManagerPasswordChange(
          latestStore,
          managerId,
          newHash
        );
        return {
          nextStore: updated.nextStore,
          result: updated.manager,
        };
      },
      `Update password for floor manager @${manager.username}`
    );

    const { token } = await signSessionToken({
      sub: updatedManager.username,
      role: 'floor_manager',
      uid: updatedManager.id,
      sv: updatedManager.sessionVersion,
      mcp: false,
    });

    const response = NextResponse.json(
      { ok: true, username: updatedManager.username },
      { headers: { 'Cache-Control': 'no-store' } }
    );
    const cookieAttrs = createSessionCookieAttributes(request, false);
    response.cookies.set(cookieAttrs.name, token, cookieAttrs);
    return response;
  } catch (err) {
    if (err instanceof DomainError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    logServerError('POST /api/auth/change-password', err);
    return NextResponse.json(
      { error: "Couldn't update password. Please try again." },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
