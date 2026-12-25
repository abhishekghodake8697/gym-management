import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientDataStore } from '@/lib/domain/types';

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

import { mutateClientStore } from '@/lib/storage/github-repo';

function encodeStore(store: ClientDataStore): string {
  return Buffer.from(JSON.stringify(store), 'utf-8').toString('base64');
}

describe('GitHub Storage SHA Optimistic Concurrency Retry', () => {
  const envBackup = { ...process.env };

  beforeEach(() => {
    process.env.GITHUB_TOKEN = 'github_pat_test_token_12345';
    process.env.GITHUB_OWNER = 'test-owner';
    process.env.GITHUB_DATA_REPO = 'gym-desk-data';
    vi.clearAllMocks();
  });

  afterEach(() => {
    process.env = { ...envBackup };
  });

  it('refetches latest SHA and retries on 409 conflict without losing concurrent updates', async () => {
    const initialStore: ClientDataStore = {
      version: 1,
      nextSequence: 2,
      updatedAt: '2026-12-25T10:00:00+05:30',
      clients: [
        {
          id: 'GM-001',
          fullName: 'Priya Nair',
          phone: '+919820145110',
          email: '',
          gender: 'Female',
          dateOfBirth: '',
          address: '',
          emergencyContact: '',
          joinDate: '2026-09-29',
          plan: 'Quarterly',
          startDate: '2026-09-29',
          endDate: '2026-12-28',
          fee: 4500,
          amountPaid: 4500,
          balanceDue: 0,
          paymentMode: 'UPI',
          notes: '',
          consentGiven: true,
          consentGivenAt: '2026-09-29T07:15:00+05:30',
          renewalHistory: [],
          paymentHistory: [],
          lastRemindedOn: null,
          lastReminderChannel: null,
          createdAt: '2026-09-29T07:15:00+05:30',
          updatedAt: '2026-09-29T07:15:00+05:30',
        },
      ],
    };

    const concurrentStore: ClientDataStore = {
      ...initialStore,
      nextSequence: 3,
      clients: [
        ...initialStore.clients,
        {
          ...initialStore.clients[0],
          id: 'GM-002',
          fullName: 'Concurrent Member',
          phone: '+919820145111',
        },
      ],
    };

    // First read returns sha-1; second read after 409 returns sha-2 with Concurrent Member
    mockGetContent
      .mockResolvedValueOnce({
        data: {
          type: 'file',
          sha: 'sha-1',
          encoding: 'base64',
          content: encodeStore(initialStore),
        },
      })
      .mockResolvedValueOnce({
        data: {
          type: 'file',
          sha: 'sha-2',
          encoding: 'base64',
          content: encodeStore(concurrentStore),
        },
      });

    // First write fails with 409 Conflict; second write succeeds
    mockCreateOrUpdateFileContents
      .mockRejectedValueOnce(Object.assign(new Error('Conflict'), { status: 409 }))
      .mockResolvedValueOnce({ data: { content: { sha: 'sha-3' } } });

    const { store: finalStore } = await mutateClientStore(
      (store) => {
        const nextId = `GM-${String(store.nextSequence).padStart(3, '0')}`;
        return {
          nextStore: {
            ...store,
            nextSequence: store.nextSequence + 1,
            clients: [
              ...store.clients,
              {
                ...store.clients[0],
                id: nextId,
                fullName: 'New Member',
                phone: '+919820145112',
              },
            ],
          },
          result: nextId,
        };
      },
      'Add New Member'
    );

    expect(mockGetContent).toHaveBeenCalledTimes(2);
    expect(mockCreateOrUpdateFileContents).toHaveBeenCalledTimes(2);
    expect(mockCreateOrUpdateFileContents.mock.calls[0][0].sha).toBe('sha-1');
    expect(mockCreateOrUpdateFileContents.mock.calls[1][0].sha).toBe('sha-2');
    // Both the concurrent member and the retried member are preserved!
    expect(finalStore.clients.map((c) => c.id)).toEqual([
      'GM-001',
      'GM-002',
      'GM-003',
    ]);
  });
});
