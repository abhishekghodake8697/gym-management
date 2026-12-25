import { normalizeIndianPhone } from '@/lib/domain/phone';

export const SAMPLE_CLIENT_SIGNATURES: ReadonlyArray<{
  id: string;
  phone: string;
}> = [
  { id: 'GM-001', phone: '+919820145110' },
  { id: 'GM-002', phone: '+919821234502' },
  { id: 'GM-003', phone: '+919845077881' },
  { id: 'GM-004', phone: '+919765432104' },
  { id: 'GM-005', phone: '+919920112235' },
  { id: 'GM-006', phone: '+919867009906' },
  { id: 'GM-007', phone: '+919811223307' },
  { id: 'GM-008', phone: '+919823456708' },
  { id: 'GM-009', phone: '+919892112209' },
  { id: 'GM-010', phone: '+919833004410' },
];

export const SAMPLE_CLIENT_COUNT = SAMPLE_CLIENT_SIGNATURES.length;

const SAMPLE_CLIENT_MAP = new Map(
  SAMPLE_CLIENT_SIGNATURES.map((s) => [s.id.toUpperCase(), s.phone])
);

export const SAMPLE_FLOOR_MANAGER_USERNAMES = [
  'manager.a',
  'manager.b',
  'manager.c',
] as const;

const SAMPLE_MANAGER_USERNAME_SET = new Set<string>(
  SAMPLE_FLOOR_MANAGER_USERNAMES
);

export function isSampleClientRecord(client: {
  id: string;
  phone: string;
  isSample?: boolean;
}): boolean {
  if (client.isSample === true) return true;
  const expectedPhone = SAMPLE_CLIENT_MAP.get(client.id.toUpperCase());
  if (!expectedPhone) return false;
  return normalizeIndianPhone(client.phone) === expectedPhone;
}

export function countSampleClients(
  clients: ReadonlyArray<{ id: string; phone: string; isSample?: boolean }>
): number {
  return clients.filter((c) => isSampleClientRecord(c)).length;
}

export function isSampleFloorManagerRecord(manager: {
  username: string;
  isSample?: boolean;
}): boolean {
  if (manager.isSample === true) return true;
  return SAMPLE_MANAGER_USERNAME_SET.has(
    manager.username.trim().replace(/^@+/, '').toLowerCase()
  );
}

export function countSampleManagers(
  managers: ReadonlyArray<{ username: string; isSample?: boolean }>
): number {
  return managers.filter((m) => isSampleFloorManagerRecord(m)).length;
}
