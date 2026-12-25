import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { hashPassword } from '@/lib/auth/password';
import { requireSysAdminApiSession } from '@/lib/auth/sys-admin';
import { toPublicFloorManager } from '@/lib/domain/floor-managers-service';
import {
  buildSampleFloorManagersSeed,
  removeSampleFloorManagersSeed,
} from '@/lib/domain/sample-seed';
import { logServerError } from '@/lib/server/error-log';
import { mutateFloorManagerStore } from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

export async function POST() {
  const auth = await requireSysAdminApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const temporaryPassword = `Tungsten@${crypto.randomBytes(3).toString('hex')}`;
    const passwordHash = await hashPassword(temporaryPassword);
    const reservedOwnerUsername = process.env.MANAGER_USERNAME?.trim();

    const { store, result } = await mutateFloorManagerStore(
      (latestStore) => {
        const seeded = buildSampleFloorManagersSeed(
          latestStore,
          passwordHash,
          reservedOwnerUsername
        );
        return {
          nextStore: seeded.nextStore,
          result: {
            addedCount: seeded.addedManagers.length,
            skippedCount: seeded.skippedCount,
          },
        };
      },
      'Load sample floor managers'
    );

    return NextResponse.json(
      {
        ok: true,
        addedCount: result.addedCount,
        skippedCount: result.skippedCount,
        temporaryPassword: result.addedCount > 0 ? temporaryPassword : null,
        managers: store.managers.map(toPublicFloorManager),
        auditLogs: store.auditLogs,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    logServerError('POST /api/sys-admin/managers/sample', err);
    return NextResponse.json(
      { error: "Couldn't load sample managers. Please try again." },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function DELETE() {
  const auth = await requireSysAdminApiSession();
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const { store, result } = await mutateFloorManagerStore(
      (latestStore) => {
        const cleaned = removeSampleFloorManagersSeed(latestStore);
        return {
          nextStore: cleaned.nextStore,
          result: { removedCount: cleaned.removedCount },
        };
      },
      'Remove sample floor managers'
    );

    return NextResponse.json(
      {
        ok: true,
        removedCount: result.removedCount,
        managers: store.managers.map(toPublicFloorManager),
        auditLogs: store.auditLogs,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    logServerError('DELETE /api/sys-admin/managers/sample', err);
    return NextResponse.json(
      { error: "Couldn't remove sample managers. Please try again." },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
