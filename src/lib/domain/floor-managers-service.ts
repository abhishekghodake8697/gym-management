import crypto from 'node:crypto';
import { getNowISTIso } from '@/lib/dates/ist';
import { DomainError } from '@/lib/domain/clients-service';
import { normalizeIndianPhone } from '@/lib/domain/phone';
import type {
  AdminAuditAction,
  AdminAuditEntry,
  FloorManagerDataStore,
  FloorManagerPublic,
  FloorManagerRecord,
  FloorManagerStatus,
} from '@/lib/domain/types';

const MAX_AUDIT_LOGS = 500;

export function normalizeFloorManagerUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function toPublicFloorManager(
  record: FloorManagerRecord
): FloorManagerPublic {
  return {
    id: record.id,
    fullName: record.fullName,
    phone: record.phone,
    username: record.username,
    status: record.status,
    mustChangePassword: record.mustChangePassword,
    sessionVersion: record.sessionVersion,
    ...(record.isSample ? { isSample: true } : {}),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    passwordChangedAt: record.passwordChangedAt,
  };
}

export function findFloorManagerByUsername(
  managers: FloorManagerRecord[],
  usernameInput: string
): FloorManagerRecord | undefined {
  const normalized = normalizeFloorManagerUsername(usernameInput);
  if (!normalized) return undefined;
  return managers.find(
    (m) => normalizeFloorManagerUsername(m.username) === normalized
  );
}

function generateNextManagerId(store: FloorManagerDataStore): {
  managerId: string;
  nextSequence: number;
} {
  const existingIds = new Set(store.managers.map((m) => m.id.toUpperCase()));
  let seq = Math.max(1, store.nextSequence);

  while (existingIds.has(`FM-${String(seq).padStart(3, '0')}`)) {
    seq += 1;
  }

  return {
    managerId: `FM-${String(seq).padStart(3, '0')}`,
    nextSequence: seq + 1,
  };
}

function assertUniqueUsername(
  managers: FloorManagerRecord[],
  username: string,
  reservedOwnerUsername?: string,
  excludeManagerId?: string
): void {
  const normalized = normalizeFloorManagerUsername(username);
  if (!normalized) {
    throw new DomainError('Enter a valid username.', 400);
  }

  if (
    reservedOwnerUsername &&
    normalized === normalizeFloorManagerUsername(reservedOwnerUsername)
  ) {
    throw new DomainError(
      'That username is reserved for the gym owner login. Choose another username.',
      409
    );
  }

  const conflict = managers.find(
    (m) =>
      m.id !== excludeManagerId &&
      normalizeFloorManagerUsername(m.username) === normalized
  );

  if (conflict) {
    throw new DomainError(
      `Username @${normalized} is already registered.`,
      409
    );
  }
}

function createAuditEntry(params: {
  action: AdminAuditAction;
  targetManagerId: string;
  targetName: string;
  targetUsername: string;
  details: string;
  nowIso: string;
}): AdminAuditEntry {
  return {
    id: `aud_${crypto.randomUUID().slice(0, 10)}`,
    action: params.action,
    targetManagerId: params.targetManagerId,
    targetName: params.targetName,
    targetUsername: params.targetUsername,
    details: params.details,
    performedBy: 'super_admin',
    timestamp: params.nowIso,
  };
}

function prependAuditEntries(
  existing: AdminAuditEntry[],
  added: AdminAuditEntry[]
): AdminAuditEntry[] {
  return [...added, ...existing].slice(0, MAX_AUDIT_LOGS);
}

export interface CreateFloorManagerInput {
  fullName: string;
  phone: string;
  username: string;
  isSample?: boolean;
}

export function buildNewFloorManagerRecord(
  store: FloorManagerDataStore,
  input: CreateFloorManagerInput,
  passwordHash: string,
  reservedOwnerUsername?: string,
  now: Date = new Date()
): { nextStore: FloorManagerDataStore; manager: FloorManagerRecord } {
  const normalizedPhone = normalizeIndianPhone(input.phone);
  if (!normalizedPhone) {
    throw new DomainError(
      'Enter a valid 10-digit Indian phone number (+91).',
      400
    );
  }

  const username = normalizeFloorManagerUsername(input.username);
  assertUniqueUsername(store.managers, username, reservedOwnerUsername);

  const fullName = input.fullName.trim();
  const { managerId, nextSequence } = generateNextManagerId(store);
  const nowIso = getNowISTIso(now);

  const manager: FloorManagerRecord = {
    id: managerId,
    fullName,
    phone: normalizedPhone,
    username,
    passwordHash,
    status: 'active',
    mustChangePassword: true,
    sessionVersion: 1,
    ...(input.isSample ? { isSample: true } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
    passwordChangedAt: null,
  };

  const auditEntry = createAuditEntry({
    action: 'added',
    targetManagerId: manager.id,
    targetName: manager.fullName,
    targetUsername: manager.username,
    details: `Created account @${manager.username} with temporary password`,
    nowIso,
  });

  return {
    nextStore: {
      ...store,
      nextSequence,
      managers: [manager, ...store.managers],
      auditLogs: prependAuditEntries(store.auditLogs, [auditEntry]),
    },
    manager,
  };
}

export interface UpdateFloorManagerInput {
  fullName?: string;
  phone?: string;
  username?: string;
  status?: FloorManagerStatus;
  newPasswordHash?: string;
}

export function applyFloorManagerUpdate(
  store: FloorManagerDataStore,
  managerId: string,
  input: UpdateFloorManagerInput,
  reservedOwnerUsername?: string,
  now: Date = new Date()
): { nextStore: FloorManagerDataStore; manager: FloorManagerRecord } {
  const index = store.managers.findIndex((m) => m.id === managerId);
  if (index === -1) {
    throw new DomainError('Floor manager account not found.', 404);
  }

  const existing = store.managers[index];
  const nowIso = getNowISTIso(now);
  const nextFullName =
    input.fullName !== undefined ? input.fullName.trim() : existing.fullName;

  let nextPhone = existing.phone;
  if (input.phone !== undefined) {
    const normalizedPhone = normalizeIndianPhone(input.phone);
    if (!normalizedPhone) {
      throw new DomainError(
        'Enter a valid 10-digit Indian phone number (+91).',
        400
      );
    }
    nextPhone = normalizedPhone;
  }

  let nextUsername = existing.username;
  if (input.username !== undefined) {
    const normalizedUsername = normalizeFloorManagerUsername(input.username);
    assertUniqueUsername(
      store.managers,
      normalizedUsername,
      reservedOwnerUsername,
      existing.id
    );
    nextUsername = normalizedUsername;
  }

  const nextStatus: FloorManagerStatus = input.status ?? existing.status;
  const statusChanged = nextStatus !== existing.status;
  const passwordWasReset = Boolean(input.newPasswordHash);
  const usernameChanged = nextUsername !== existing.username;

  const changedFields: string[] = [];
  if (nextFullName !== existing.fullName) changedFields.push('name');
  if (nextPhone !== existing.phone) changedFields.push('phone');
  if (usernameChanged) changedFields.push(`username (@${nextUsername})`);

  // End active sessions whenever account is disabled, username changes, or password is reset
  const shouldInvalidateSessions =
    (statusChanged && nextStatus === 'disabled') ||
    passwordWasReset ||
    usernameChanged;

  const updated: FloorManagerRecord = {
    ...existing,
    fullName: nextFullName,
    phone: nextPhone,
    username: nextUsername,
    passwordHash: input.newPasswordHash ?? existing.passwordHash,
    status: nextStatus,
    mustChangePassword: passwordWasReset ? true : existing.mustChangePassword,
    sessionVersion: shouldInvalidateSessions
      ? existing.sessionVersion + 1
      : existing.sessionVersion,
    updatedAt: nowIso,
  };

  const addedAudit: AdminAuditEntry[] = [];
  if (changedFields.length > 0) {
    addedAudit.push(
      createAuditEntry({
        action: 'edited',
        targetManagerId: updated.id,
        targetName: updated.fullName,
        targetUsername: updated.username,
        details: `Updated ${changedFields.join(', ')}`,
        nowIso,
      })
    );
  }
  if (statusChanged) {
    addedAudit.push(
      createAuditEntry({
        action: nextStatus === 'disabled' ? 'disabled' : 'enabled',
        targetManagerId: updated.id,
        targetName: updated.fullName,
        targetUsername: updated.username,
        details:
          nextStatus === 'disabled'
            ? 'Disabled account and ended active sessions'
            : 'Enabled account',
        nowIso,
      })
    );
  }
  if (passwordWasReset) {
    addedAudit.push(
      createAuditEntry({
        action: 'password_reset',
        targetManagerId: updated.id,
        targetName: updated.fullName,
        targetUsername: updated.username,
        details:
          'Reset temporary password and ended existing sessions',
        nowIso,
      })
    );
  }

  const nextManagers = [...store.managers];
  nextManagers[index] = updated;

  return {
    nextStore: {
      ...store,
      managers: nextManagers,
      auditLogs: prependAuditEntries(store.auditLogs, addedAudit),
    },
    manager: updated,
  };
}

export function applyFloorManagerPasswordChange(
  store: FloorManagerDataStore,
  managerId: string,
  newPasswordHash: string,
  now: Date = new Date()
): { nextStore: FloorManagerDataStore; manager: FloorManagerRecord } {
  const index = store.managers.findIndex((m) => m.id === managerId);
  if (index === -1) {
    throw new DomainError('Floor manager account not found.', 404);
  }

  const existing = store.managers[index];
  if (existing.status !== 'active') {
    throw new DomainError('This account is disabled.', 403);
  }

  const nowIso = getNowISTIso(now);
  const updated: FloorManagerRecord = {
    ...existing,
    passwordHash: newPasswordHash,
    mustChangePassword: false,
    sessionVersion: existing.sessionVersion + 1,
    passwordChangedAt: nowIso,
    updatedAt: nowIso,
  };

  const nextManagers = [...store.managers];
  nextManagers[index] = updated;

  return {
    nextStore: {
      ...store,
      managers: nextManagers,
    },
    manager: updated,
  };
}

export function applyFloorManagerDeletion(
  store: FloorManagerDataStore,
  managerId: string,
  now: Date = new Date()
): { nextStore: FloorManagerDataStore; deletedManager: FloorManagerRecord } {
  const index = store.managers.findIndex((m) => m.id === managerId);
  if (index === -1) {
    throw new DomainError('Floor manager account not found.', 404);
  }

  const deletedManager = store.managers[index];
  const nowIso = getNowISTIso(now);

  const auditEntry = createAuditEntry({
    action: 'deleted',
    targetManagerId: deletedManager.id,
    targetName: deletedManager.fullName,
    targetUsername: deletedManager.username,
    details: `Deleted @${deletedManager.username} and ended active sessions`,
    nowIso,
  });

  return {
    nextStore: {
      ...store,
      managers: store.managers.filter((m) => m.id !== managerId),
      auditLogs: prependAuditEntries(store.auditLogs, [auditEntry]),
    },
    deletedManager,
  };
}
