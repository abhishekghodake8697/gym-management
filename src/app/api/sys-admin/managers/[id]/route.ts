import { NextRequest, NextResponse } from 'next/server';
import { hashPassword } from '@/lib/auth/password';
import { requireSysAdminApiSession } from '@/lib/auth/sys-admin';
import { DomainError } from '@/lib/domain/clients-service';
import {
  applyFloorManagerDeletion,
  applyFloorManagerUpdate,
  toPublicFloorManager,
} from '@/lib/domain/floor-managers-service';
import {
  extractZodFieldErrors,
  updateFloorManagerSchema,
} from '@/lib/domain/schemas';
import { logServerError } from '@/lib/server/error-log';
import { mutateFloorManagerStore } from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

function handleRouteError(
  context: string,
  err: unknown,
  fallbackMessage: string
): NextResponse {
  if (err instanceof DomainError) {
    return NextResponse.json(
      { error: err.message },
      { status: err.statusCode, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  logServerError(context, err);
  return NextResponse.json(
    { error: fallbackMessage },
    { status: 500, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireSysAdminApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = updateFloorManagerSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ||
            'Please fix the highlighted fields.',
          fieldErrors: extractZodFieldErrors(parsed.error.issues),
        },
        { status: 400 }
      );
    }

    const newPasswordHash =
      parsed.data.resetPassword && parsed.data.resetPassword.length > 0
        ? await hashPassword(parsed.data.resetPassword)
        : undefined;

    const reservedOwnerUsername = process.env.MANAGER_USERNAME?.trim();

    const { store, result: manager } = await mutateFloorManagerStore(
      (latestStore) => {
        const updated = applyFloorManagerUpdate(
          latestStore,
          id,
          {
            fullName: parsed.data.fullName,
            phone: parsed.data.phone,
            username: parsed.data.username,
            status: parsed.data.status,
            newPasswordHash,
          },
          reservedOwnerUsername
        );
        return {
          nextStore: updated.nextStore,
          result: updated.manager,
        };
      },
      `Update floor manager ${id}`
    );

    return NextResponse.json(
      {
        manager: toPublicFloorManager(manager),
        managers: store.managers.map(toPublicFloorManager),
        auditLogs: store.auditLogs,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return handleRouteError(
      'PATCH /api/sys-admin/managers/[id]',
      err,
      "Couldn't update floor manager. Please try again."
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireSysAdminApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { id } = await context.params;
    const { store, result: deletedManager } = await mutateFloorManagerStore(
      (latestStore) => {
        const deleted = applyFloorManagerDeletion(latestStore, id);
        return {
          nextStore: deleted.nextStore,
          result: deleted.deletedManager,
        };
      },
      `Delete floor manager ${id}`
    );

    return NextResponse.json(
      {
        ok: true,
        deletedId: deletedManager.id,
        managers: store.managers.map(toPublicFloorManager),
        auditLogs: store.auditLogs,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return handleRouteError(
      'DELETE /api/sys-admin/managers/[id]',
      err,
      "Couldn't delete floor manager. Please try again."
    );
  }
}
