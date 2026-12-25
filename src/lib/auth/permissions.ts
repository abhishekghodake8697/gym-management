import type { UserPermissions, UserRole } from '@/lib/domain/types';

export function getRolePermissions(role: UserRole): UserPermissions {
  if (role === 'owner') {
    return {
      canDeleteClients: true,
      canExportExcel: true,
      canBroadcast: true,
      canManageLogins: false,
    };
  }

  return {
    canDeleteClients: false,
    canExportExcel: true,
    canBroadcast: false,
    canManageLogins: false,
  };
}
