import sampleClientsFile from '../../../sample-data/clients.json';
import { addDaysIST, diffCalendarDays, getTodayIST } from '@/lib/dates/ist';
import {
  applyFloorManagerDeletion,
  buildNewFloorManagerRecord,
  normalizeFloorManagerUsername,
} from '@/lib/domain/floor-managers-service';
import { normalizeIndianPhone } from '@/lib/domain/phone';
import {
  isSampleClientRecord,
  isSampleFloorManagerRecord,
} from '@/lib/domain/sample-markers';
import type {
  ClientDataStore,
  ClientRecord,
  FloorManagerDataStore,
  FloorManagerRecord,
} from '@/lib/domain/types';

const SAMPLE_BASELINE_DATE = '2026-12-26';
const SAMPLE_SHIFT_THRESHOLD_DATE = '2026-12-29';

export const SAMPLE_FLOOR_MANAGERS: ReadonlyArray<{
  fullName: string;
  phone: string;
  username: string;
}> = [
  {
    fullName: 'Sample Manager A',
    phone: '+919820100011',
    username: 'manager.a',
  },
  {
    fullName: 'Sample Manager B',
    phone: '+919820100012',
    username: 'manager.b',
  },
  {
    fullName: 'Sample Manager C',
    phone: '+919820100013',
    username: 'manager.c',
  },
];

function extractNumericSuffix(clientId: string): number {
  const match = /^GM-(\d+)$/i.exec(clientId.trim());
  return match ? Number(match[1]) : 0;
}

export function getSampleClientRecords(
  todayIST: string = getTodayIST()
): ClientRecord[] {
  const rawClients = (sampleClientsFile.clients ?? []) as ClientRecord[];
  const dayShift =
    todayIST > SAMPLE_SHIFT_THRESHOLD_DATE
      ? diffCalendarDays(SAMPLE_BASELINE_DATE, todayIST)
      : 0;

  return rawClients.map((client) => {
    const cloned = structuredClone(client);
    if (dayShift === 0) {
      return cloned;
    }

    return {
      ...cloned,
      joinDate: addDaysIST(cloned.joinDate, dayShift),
      startDate: addDaysIST(cloned.startDate, dayShift),
      endDate: addDaysIST(cloned.endDate, dayShift),
      renewalHistory: cloned.renewalHistory.map((entry) => ({
        ...entry,
        date: addDaysIST(entry.date, dayShift),
        startDate: addDaysIST(entry.startDate, dayShift),
        endDate: addDaysIST(entry.endDate, dayShift),
      })),
      paymentHistory: cloned.paymentHistory.map((entry) => ({
        ...entry,
        date: addDaysIST(entry.date, dayShift),
      })),
    };
  });
}

export function mergeSampleClients(
  store: ClientDataStore,
  todayIST: string = getTodayIST()
): {
  nextStore: ClientDataStore;
  addedCount: number;
  skippedCount: number;
} {
  const existingIds = new Set(store.clients.map((c) => c.id.toUpperCase()));
  const existingPhones = new Set(
    store.clients
      .map((c) => normalizeIndianPhone(c.phone))
      .filter((p): p is string => Boolean(p))
  );

  const sampleRecords = getSampleClientRecords(todayIST);
  const toAdd: ClientRecord[] = [];
  let skippedCount = 0;

  for (const sample of sampleRecords) {
    const sampleIdUpper = sample.id.toUpperCase();
    const samplePhone = normalizeIndianPhone(sample.phone);
    const hasDuplicate =
      existingIds.has(sampleIdUpper) ||
      (samplePhone !== null && existingPhones.has(samplePhone));

    if (hasDuplicate) {
      skippedCount += 1;
      continue;
    }

    existingIds.add(sampleIdUpper);
    if (samplePhone) existingPhones.add(samplePhone);
    toAdd.push({ ...sample, isSample: true });
  }

  const nextClients = [...store.clients, ...toAdd];
  const maxNumericId = nextClients.reduce(
    (max, client) => Math.max(max, extractNumericSuffix(client.id)),
    0
  );

  return {
    nextStore: {
      ...store,
      nextSequence: Math.max(store.nextSequence, maxNumericId + 1),
      clients: nextClients,
    },
    addedCount: toAdd.length,
    skippedCount,
  };
}

export function removeSampleClients(store: ClientDataStore): {
  nextStore: ClientDataStore;
  removedCount: number;
} {
  const remaining = store.clients.filter((c) => !isSampleClientRecord(c));
  const removedCount = store.clients.length - remaining.length;

  return {
    nextStore: {
      ...store,
      clients: remaining,
    },
    removedCount,
  };
}

export function buildSampleFloorManagersSeed(
  store: FloorManagerDataStore,
  passwordHash: string,
  reservedOwnerUsername?: string,
  now: Date = new Date()
): {
  nextStore: FloorManagerDataStore;
  addedManagers: FloorManagerRecord[];
  skippedCount: number;
} {
  let workingStore = store;
  const addedManagers: FloorManagerRecord[] = [];
  let skippedCount = 0;

  const existingUsernames = new Set(
    workingStore.managers.map((m) => normalizeFloorManagerUsername(m.username))
  );
  const normalizedOwner = reservedOwnerUsername
    ? normalizeFloorManagerUsername(reservedOwnerUsername)
    : null;

  for (const sample of SAMPLE_FLOOR_MANAGERS) {
    const normalizedSampleUser = normalizeFloorManagerUsername(sample.username);
    if (
      existingUsernames.has(normalizedSampleUser) ||
      (normalizedOwner && normalizedSampleUser === normalizedOwner)
    ) {
      skippedCount += 1;
      continue;
    }

    const built = buildNewFloorManagerRecord(
      workingStore,
      { ...sample, isSample: true },
      passwordHash,
      reservedOwnerUsername,
      now
    );
    workingStore = built.nextStore;
    addedManagers.push(built.manager);
    existingUsernames.add(normalizedSampleUser);
  }

  return {
    nextStore: workingStore,
    addedManagers,
    skippedCount,
  };
}

export function removeSampleFloorManagersSeed(
  store: FloorManagerDataStore,
  now: Date = new Date()
): {
  nextStore: FloorManagerDataStore;
  removedCount: number;
} {
  let workingStore = store;
  const targets = store.managers.filter((m) => isSampleFloorManagerRecord(m));

  for (const target of targets) {
    const deleted = applyFloorManagerDeletion(workingStore, target.id, now);
    workingStore = deleted.nextStore;
  }

  return {
    nextStore: workingStore,
    removedCount: targets.length,
  };
}
