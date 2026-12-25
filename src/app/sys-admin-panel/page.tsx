import type { Metadata } from 'next';
import { SysAdminPanelClient } from '@/components/sys-admin/SysAdminPanelClient';
import { getSysAdminSession } from '@/lib/auth/sys-admin';
import { toPublicFloorManager } from '@/lib/domain/floor-managers-service';
import type {
  AdminAuditEntry,
  FloorManagerPublic,
} from '@/lib/domain/types';
import { logServerError } from '@/lib/server/error-log';
import {
  isGitHubStorageConfigured,
  readFloorManagerStore,
} from '@/lib/storage/github-repo';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'System Admin Panel — Tungsten Fitness',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function SysAdminPanelPage() {
  const session = await getSysAdminSession();

  let initialManagers: FloorManagerPublic[] = [];
  let initialAuditLogs: AdminAuditEntry[] = [];

  if (session && isGitHubStorageConfigured()) {
    try {
      const { store } = await readFloorManagerStore();
      initialManagers = store.managers.map(toPublicFloorManager);
      initialAuditLogs = store.auditLogs;
    } catch (err) {
      logServerError('SysAdminPanelPage load', err);
    }
  }

  return (
    <SysAdminPanelClient
      initialAuthenticated={Boolean(session)}
      initialManagers={initialManagers}
      initialAuditLogs={initialAuditLogs}
    />
  );
}
