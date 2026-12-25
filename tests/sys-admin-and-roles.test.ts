import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FloorManagerDataStore } from '@/lib/domain/types';

const mockGetContent = vi.fn();
const mockCreateOrUpdateFileContents = vi.fn();
const mockGetRepo = vi.fn();

vi.mock('@octokit/rest', () => {
  return {
    Octokit: class MockOctokit {
      repos = {
        getContent: mockGetContent,
        createOrUpdateFileContents: mockCreateOrUpdateFileContents,
        get: mockGetRepo,
      };
    },
  };
});

import { hashPassword, verifyPasswordHash } from '@/lib/auth/password';
import { getRolePermissions } from '@/lib/auth/permissions';
import {
  checkSysAdminRateLimit,
  recordFailedSysAdminLogin,
  resetSysAdminRateLimit,
} from '@/lib/auth/rate-limit';
import { resolveActiveGymAuth } from '@/lib/auth/server-guard';
import { signSessionToken } from '@/lib/auth/session';
import {
  createSysAdminCookieAttributes,
  getSysAdminKey,
  signSysAdminSessionToken,
  SYS_ADMIN_SESSION_TTL_SECONDS,
  SysAdminConfigError,
  verifySuperAdminKey,
  verifySysAdminSessionToken,
} from '@/lib/auth/sys-admin';
import { DomainError } from '@/lib/domain/clients-service';
import {
  applyFloorManagerDeletion,
  applyFloorManagerPasswordChange,
  applyFloorManagerUpdate,
  buildNewFloorManagerRecord,
  toPublicFloorManager,
} from '@/lib/domain/floor-managers-service';
import {
  buildSampleFloorManagersSeed,
  mergeSampleClients,
  removeSampleClients,
  removeSampleFloorManagersSeed,
} from '@/lib/domain/sample-seed';

function encodeManagersStore(store: FloorManagerDataStore): string {
  return Buffer.from(JSON.stringify(store), 'utf-8').toString('base64');
}

describe('System Admin Auth, Floor Manager Lifecycle & Role Enforcement', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env.AUTH_SESSION_SECRET =
      'test_secret_at_least_32_characters_long_12345';
    process.env.SYS_ADMIN_KEY =
      'super_secret_random_admin_key_64_chars_1234567890abcdef12345678';
    process.env.MANAGER_USERNAME = 'admin';
    process.env.MANAGER_PASSWORD = 'admin123';
    process.env.GITHUB_TOKEN = 'github_pat_test_token';
    process.env.GITHUB_OWNER = 'test-owner';
    process.env.GITHUB_DATA_REPO = 'gym-desk-data';
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...envBackup };
  });

  it('validates SYS_ADMIN_KEY on server, issues short-lived HttpOnly cookie, and isolates tokens from gym sessions', async () => {
    expect(getSysAdminKey().length).toBeGreaterThanOrEqual(16);
    expect(verifySuperAdminKey(process.env.SYS_ADMIN_KEY!)).toBe(true);
    expect(verifySuperAdminKey('wrong-key')).toBe(false);

    process.env.SYS_ADMIN_KEY = 'short';
    expect(() => getSysAdminKey()).toThrow(SysAdminConfigError);
    process.env.SYS_ADMIN_KEY =
      'super_secret_random_admin_key_64_chars_1234567890abcdef12345678';

    const now = 1_766_700_000;
    const { token, expiresAt } = await signSysAdminSessionToken(now);
    expect(expiresAt).toBe(now + SYS_ADMIN_SESSION_TTL_SECONDS);

    expect(await verifySysAdminSessionToken(token, now + 60)).not.toBeNull();
    expect(
      await verifySysAdminSessionToken(
        token,
        now + SYS_ADMIN_SESSION_TTL_SECONDS + 1
      )
    ).toBeNull();

    // Gym owner session token must never pass sys-admin verification
    const gymToken = await signSessionToken({
      sub: 'admin',
      role: 'owner',
      mcp: false,
    });
    expect(await verifySysAdminSessionToken(gymToken.token)).toBeNull();

    const fakeReq = new Request('https://tungsten.example.com/api/sys-admin/auth');
    const cookie = createSysAdminCookieAttributes(fakeReq, false);
    expect(cookie).toEqual({
      name: 'sys_admin_session',
      httpOnly: true,
      sameSite: 'strict',
      secure: true,
      path: '/',
      maxAge: SYS_ADMIN_SESSION_TTL_SECONDS,
    });
  });

  it('rate limits repeated super-admin key failures', () => {
    const ip = '198.51.100.44';
    const t0 = 2_000_000;
    resetSysAdminRateLimit(ip);
    expect(checkSysAdminRateLimit(ip, t0).allowed).toBe(true);

    for (let i = 0; i < 4; i++) {
      const attempt = recordFailedSysAdminLogin(ip, t0 + i * 500);
      expect(attempt.locked).toBe(false);
    }

    const fifth = recordFailedSysAdminLogin(ip, t0 + 3000);
    expect(fifth.locked).toBe(true);
    expect(checkSysAdminRateLimit(ip, t0 + 4000).allowed).toBe(false);
    resetSysAdminRateLimit(ip);
  });

  it('hashes floor manager passwords with bcrypt, tracks full audit trail, and invalidates sessions on disable/reset/delete', async () => {
    const emptyStore: FloorManagerDataStore = {
      version: 1,
      nextSequence: 1,
      updatedAt: '2026-12-26T00:00:00+05:30',
      managers: [],
      auditLogs: [],
    };

    const tempHash = await hashPassword('TempPass123');
    expect(tempHash.startsWith('$2')).toBe(true);
    expect(await verifyPasswordHash('TempPass123', tempHash)).toBe(true);

    // Reject reserved owner username
    expect(() =>
      buildNewFloorManagerRecord(
        emptyStore,
        { fullName: 'Owner Copy', phone: '9820100001', username: 'admin' },
        tempHash,
        'admin'
      )
    ).toThrow(DomainError);

    // Create floor manager
    const created = buildNewFloorManagerRecord(
      emptyStore,
      {
        fullName: 'Rohan Sharma',
        phone: '9820100001',
        username: 'Manager.Rohan',
      },
      tempHash,
      'admin',
      new Date('2026-12-26T03:30:00Z')
    );

    expect(created.manager.id).toBe('FM-001');
    expect(created.manager.username).toBe('manager.rohan');
    expect(created.manager.phone).toBe('+919820100001');
    expect(created.manager.status).toBe('active');
    expect(created.manager.mustChangePassword).toBe(true);
    expect(created.manager.sessionVersion).toBe(1);
    expect(created.nextStore.auditLogs[0].action).toBe('added');

    // Public projection omits passwordHash
    const publicView = toPublicFloorManager(created.manager);
    expect('passwordHash' in publicView).toBe(false);

    // Duplicate username rejected
    expect(() =>
      buildNewFloorManagerRecord(
        created.nextStore,
        { fullName: 'Other', phone: '9820100002', username: 'manager.rohan' },
        tempHash,
        'admin'
      )
    ).toThrow(DomainError);

    // Manager completes first-login password change
    const newHash = await hashPassword('PermanentPass123');
    const changed = applyFloorManagerPasswordChange(
      created.nextStore,
      'FM-001',
      newHash
    );
    expect(changed.manager.mustChangePassword).toBe(false);
    expect(changed.manager.sessionVersion).toBe(2);
    expect(changed.manager.passwordChangedAt).not.toBeNull();

    // Admin edits + disables -> bumps sessionVersion and writes audit logs
    const disabled = applyFloorManagerUpdate(
      changed.nextStore,
      'FM-001',
      {
        fullName: 'Rohan S.',
        status: 'disabled',
      },
      'admin'
    );
    expect(disabled.manager.status).toBe('disabled');
    expect(disabled.manager.sessionVersion).toBe(3);
    expect(disabled.nextStore.auditLogs.map((l) => l.action)).toContain(
      'disabled'
    );
    expect(disabled.nextStore.auditLogs.map((l) => l.action)).toContain(
      'edited'
    );

    // Admin resets password & re-enables -> requires password change again
    const resetHash = await hashPassword('ResetTemp999');
    const reset = applyFloorManagerUpdate(
      disabled.nextStore,
      'FM-001',
      {
        status: 'active',
        newPasswordHash: resetHash,
      },
      'admin'
    );
    expect(reset.manager.mustChangePassword).toBe(true);
    expect(reset.manager.sessionVersion).toBe(4);
    expect(reset.nextStore.auditLogs.slice(0, 2).map((l) => l.action)).toEqual([
      'enabled',
      'password_reset',
    ]);

    // Admin deletes -> removes account & logs deleted audit entry
    const deleted = applyFloorManagerDeletion(reset.nextStore, 'FM-001');
    expect(deleted.nextStore.managers).toHaveLength(0);
    expect(deleted.nextStore.auditLogs[0].action).toBe('deleted');
    expect(deleted.nextStore.auditLogs[0].targetUsername).toBe('manager.rohan');
  }, 15_000);

  it('enforces role permissions and immediately revokes floor manager sessions when disabled or deleted', async () => {
    expect(getRolePermissions('owner')).toEqual({
      canDeleteClients: true,
      canExportExcel: true,
      canBroadcast: true,
      canManageLogins: false,
    });
    expect(getRolePermissions('floor_manager')).toEqual({
      canDeleteClients: false,
      canExportExcel: true,
      canBroadcast: false,
      canManageLogins: false,
    });

    const hash = await hashPassword('TempPass123');
    const store: FloorManagerDataStore = {
      version: 1,
      nextSequence: 2,
      updatedAt: '2026-12-26T00:00:00+05:30',
      managers: [
        {
          id: 'FM-001',
          fullName: 'Priya Manager',
          phone: '+919820100001',
          username: 'manager.priya',
          passwordHash: hash,
          status: 'active',
          mustChangePassword: true,
          sessionVersion: 1,
          createdAt: '2026-12-26T00:00:00+05:30',
          updatedAt: '2026-12-26T00:00:00+05:30',
          passwordChangedAt: null,
        },
      ],
      auditLogs: [],
    };

    const fmToken = await signSessionToken({
      sub: 'manager.priya',
      role: 'floor_manager',
      uid: 'FM-001',
      sv: 1,
      mcp: true,
    });

    // Active session with mustChangePassword=true
    mockGetContent.mockResolvedValueOnce({
      data: {
        type: 'file',
        sha: 'sha-1',
        encoding: 'base64',
        content: encodeManagersStore(store),
      },
    });
    const activeRes = await resolveActiveGymAuth(fmToken.token);
    expect(activeRes.valid).toBe(true);
    if (activeRes.valid) {
      expect(activeRes.auth.mustChangePassword).toBe(true);
      expect(activeRes.auth.permissions.canDeleteClients).toBe(false);
      expect(activeRes.auth.permissions.canExportExcel).toBe(true);
      expect(activeRes.auth.permissions.canBroadcast).toBe(false);
    }

    // Deleted manager session is immediately invalid
    mockGetContent.mockResolvedValueOnce({
      data: {
        type: 'file',
        sha: 'sha-2',
        encoding: 'base64',
        content: encodeManagersStore({ ...store, managers: [] }),
      },
    });
    const deletedRes = await resolveActiveGymAuth(fmToken.token);
    expect(deletedRes.valid).toBe(false);
  }, 15_000);

  it('merges sample clients non-destructively and seeds sample floor managers', async () => {
    const emptyClientStore = {
      version: 1,
      nextSequence: 1,
      updatedAt: '2026-12-26T00:00:00+05:30',
      clients: [],
      broadcasts: [],
    };
    const firstMerge = mergeSampleClients(emptyClientStore, '2026-12-26');
    expect(firstMerge.addedCount).toBe(10);
    expect(firstMerge.skippedCount).toBe(0);
    expect(firstMerge.nextStore.nextSequence).toBe(11);

    // Repeating merge skips duplicates without overwriting
    const secondMerge = mergeSampleClients(firstMerge.nextStore, '2026-12-26');
    expect(secondMerge.addedCount).toBe(0);
    expect(secondMerge.skippedCount).toBe(10);

    // Shifts sample dates forward cleanly for future dates
    const futureMerge = mergeSampleClients(emptyClientStore, '2027-02-01');
    expect(futureMerge.addedCount).toBe(10);
    const priya = futureMerge.nextStore.clients.find((c) => c.id === 'GM-001');
    expect(priya?.endDate).toBe('2027-02-03');

    const emptyMgrStore: FloorManagerDataStore = {
      version: 1,
      nextSequence: 1,
      updatedAt: '2026-12-26T00:00:00+05:30',
      managers: [],
      auditLogs: [],
    };
    const hash = await hashPassword('TempPass123');
    const mgrSeed = buildSampleFloorManagersSeed(
      emptyMgrStore,
      hash,
      'admin'
    );
    expect(mgrSeed.addedManagers.map((m) => m.username)).toEqual([
      'manager.a',
      'manager.b',
      'manager.c',
    ]);
    expect(mgrSeed.nextStore.auditLogs).toHaveLength(3);

    const repeatMgrSeed = buildSampleFloorManagersSeed(
      mgrSeed.nextStore,
      hash,
      'admin'
    );
    expect(repeatMgrSeed.addedManagers).toHaveLength(0);
    expect(repeatMgrSeed.skippedCount).toBe(3);

    // Removing sample floor managers preserves custom managers and logs deletions
    const withCustomMgr = buildNewFloorManagerRecord(
      mgrSeed.nextStore,
      {
        fullName: 'Real Floor Lead',
        phone: '+919820100099',
        username: 'real.lead',
      },
      hash,
      'admin'
    );
    const removedMgrs = removeSampleFloorManagersSeed(withCustomMgr.nextStore);
    expect(removedMgrs.removedCount).toBe(3);
    expect(removedMgrs.nextStore.managers.map((m) => m.username)).toEqual([
      'real.lead',
    ]);
    expect(
      removedMgrs.nextStore.auditLogs.slice(0, 3).map((l) => l.action)
    ).toEqual(['deleted', 'deleted', 'deleted']);

    // Removing sample clients preserves manually added clients
    const customClient = {
      ...firstMerge.nextStore.clients[0],
      id: 'GM-099',
      fullName: 'Real Member',
      phone: '+919999988888',
      isSample: false,
    };
    const removedClients = removeSampleClients({
      ...firstMerge.nextStore,
      clients: [...firstMerge.nextStore.clients, customClient],
    });
    expect(removedClients.removedCount).toBe(10);
    expect(removedClients.nextStore.clients.map((c) => c.id)).toEqual([
      'GM-099',
    ]);
  });
});
