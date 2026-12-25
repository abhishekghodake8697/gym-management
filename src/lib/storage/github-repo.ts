import { Octokit } from '@octokit/rest';
import { getNowISTIso } from '@/lib/dates/ist';
import type {
  ClientDataStore,
  FloorManagerDataStore,
} from '@/lib/domain/types';

if (typeof window !== 'undefined') {
  throw new Error('github-repo storage module must only run on the server.');
}

const DEFAULT_FILE_PATH = 'data/clients.json';
const MAX_CONFLICT_RETRIES = 4;

export class StorageConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StorageConfigError';
  }
}

export class StorageOperationError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode: number = 500) {
    super(message);
    this.name = 'StorageOperationError';
    this.statusCode = statusCode;
  }
}

interface GitHubStorageConfig {
  token: string;
  owner: string;
  repo: string;
  branch?: string;
  filePath: string;
  managersFilePath: string;
}

function resolveManagersFilePath(clientFilePath: string): string {
  const override = process.env.GITHUB_MANAGERS_FILE_PATH?.trim();
  if (override) return override;
  const slashIndex = clientFilePath.lastIndexOf('/');
  if (slashIndex === -1) {
    return 'floor-managers.json';
  }
  return `${clientFilePath.slice(0, slashIndex)}/floor-managers.json`;
}

export function isGitHubStorageConfigured(): boolean {
  return Boolean(
    process.env.GITHUB_TOKEN?.trim() &&
      process.env.GITHUB_OWNER?.trim() &&
      process.env.GITHUB_DATA_REPO?.trim()
  );
}

function getStorageConfig(): GitHubStorageConfig {
  const token = process.env.GITHUB_TOKEN?.trim();
  const owner = process.env.GITHUB_OWNER?.trim();
  const repo = process.env.GITHUB_DATA_REPO?.trim();
  const branch = process.env.GITHUB_DATA_BRANCH?.trim() || undefined;
  const filePath =
    process.env.GITHUB_DATA_FILE_PATH?.trim() || DEFAULT_FILE_PATH;

  if (!token || !owner || !repo) {
    throw new StorageConfigError(
      'GitHub data storage is not configured. Check GITHUB_TOKEN, GITHUB_OWNER, and GITHUB_DATA_REPO.'
    );
  }

  return {
    token,
    owner,
    repo,
    branch,
    filePath,
    managersFilePath: resolveManagersFilePath(filePath),
  };
}

function createOctokit(token: string): Octokit {
  const baseUrl = process.env.GITHUB_API_URL?.trim() || undefined;
  return new Octokit({
    auth: token,
    ...(baseUrl ? { baseUrl } : {}),
    request: {
      fetch: (url: RequestInfo | URL, options?: RequestInit) =>
        fetch(url, { ...options, cache: 'no-store' }),
    },
  });
}

function emptyStore(): ClientDataStore {
  return {
    version: 1,
    nextSequence: 1,
    updatedAt: getNowISTIso(),
    clients: [],
    broadcasts: [],
  };
}

function emptyFloorManagerStore(): FloorManagerDataStore {
  return {
    version: 1,
    nextSequence: 1,
    updatedAt: getNowISTIso(),
    managers: [],
    auditLogs: [],
  };
}

function parseStoreJson(raw: string): ClientDataStore {
  const parsed = JSON.parse(raw) as Partial<ClientDataStore>;
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.clients)) {
    throw new StorageOperationError(
      'Stored clients JSON file is malformed or missing a clients array.',
      500
    );
  }

  return {
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    nextSequence:
      typeof parsed.nextSequence === 'number' && parsed.nextSequence >= 1
        ? parsed.nextSequence
        : parsed.clients.length + 1,
    updatedAt:
      typeof parsed.updatedAt === 'string'
        ? parsed.updatedAt
        : getNowISTIso(),
    clients: parsed.clients,
    broadcasts: Array.isArray(parsed.broadcasts) ? parsed.broadcasts : [],
  };
}

function parseFloorManagerStoreJson(raw: string): FloorManagerDataStore {
  const parsed = JSON.parse(raw) as Partial<FloorManagerDataStore>;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.managers)
  ) {
    throw new StorageOperationError(
      'Stored floor managers JSON file is malformed or missing a managers array.',
      500
    );
  }

  return {
    version: typeof parsed.version === 'number' ? parsed.version : 1,
    nextSequence:
      typeof parsed.nextSequence === 'number' && parsed.nextSequence >= 1
        ? parsed.nextSequence
        : parsed.managers.length + 1,
    updatedAt:
      typeof parsed.updatedAt === 'string'
        ? parsed.updatedAt
        : getNowISTIso(),
    managers: parsed.managers,
    auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
  };
}

function getErrorStatus(err: unknown): number | undefined {
  if (err && typeof err === 'object' && 'status' in err) {
    const status = (err as { status?: unknown }).status;
    return typeof status === 'number' ? status : undefined;
  }
  return undefined;
}

function toFriendlyStorageError(err: unknown): StorageOperationError {
  if (err instanceof StorageConfigError || err instanceof StorageOperationError) {
    return err instanceof StorageOperationError
      ? err
      : new StorageOperationError(err.message, 500);
  }

  const status = getErrorStatus(err);
  if (status === 401) {
    return new StorageOperationError(
      'GitHub rejected the token (401 Unauthorized). Check GITHUB_TOKEN validity and permissions.',
      502
    );
  }
  if (status === 403) {
    return new StorageOperationError(
      'GitHub denied access (403 Forbidden). Ensure GITHUB_TOKEN has Contents read/write access on the private data repo.',
      502
    );
  }
  if (status === 404) {
    return new StorageOperationError(
      'Configured GitHub data repository or branch was not found (404). Check GITHUB_OWNER, GITHUB_DATA_REPO, and GITHUB_DATA_BRANCH.',
      502
    );
  }
  if (status === 409 || status === 422) {
    return new StorageOperationError(
      'Save conflict persisted after retrying. Another update modified the data simultaneously—please try saving again.',
      409
    );
  }

  const message =
    err instanceof Error ? err.message : 'Unknown GitHub storage error.';
  return new StorageOperationError(
    `Failed to communicate with GitHub storage: ${message}`,
    502
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isShaConflictError(err: unknown): boolean {
  const status = getErrorStatus(err);
  if (status === 409) return true;
  if (status === 422 && err instanceof Error) {
    const msg = err.message.toLowerCase();
    return (
      msg.includes('sha') ||
      msg.includes('does not match') ||
      msg.includes('wasn\'t supplied')
    );
  }
  return false;
}

async function readJsonStore<S>(
  filePath: string,
  emptyFactory: () => S,
  parser: (raw: string) => S
): Promise<{ store: S; sha?: string }> {
  const config = getStorageConfig();
  const octokit = createOctokit(config.token);

  try {
    const response = await octokit.repos.getContent({
      owner: config.owner,
      repo: config.repo,
      path: filePath,
      ...(config.branch ? { ref: config.branch } : {}),
    });

    if (Array.isArray(response.data) || response.data.type !== 'file') {
      throw new StorageOperationError(
        `Expected "${filePath}" to be a file in ${config.owner}/${config.repo}, but found a directory or non-file object.`,
        500
      );
    }

    const { sha, content, encoding } = response.data;
    let decodedText = '';

    if (content && encoding === 'base64') {
      decodedText = Buffer.from(content.replace(/\n/g, ''), 'base64').toString(
        'utf-8'
      );
    } else if (sha) {
      // Fallback for files larger than Contents API inline threshold (>1 MB)
      const blob = await octokit.git.getBlob({
        owner: config.owner,
        repo: config.repo,
        file_sha: sha,
      });
      decodedText = Buffer.from(
        blob.data.content.replace(/\n/g, ''),
        'base64'
      ).toString('utf-8');
    }

    if (!decodedText.trim()) {
      return { store: emptyFactory(), sha };
    }

    return { store: parser(decodedText), sha };
  } catch (err) {
    const status = getErrorStatus(err);
    if (status === 404) {
      // Distinguish between missing data file vs missing repository/branch
      try {
        await octokit.repos.get({
          owner: config.owner,
          repo: config.repo,
        });
        return { store: emptyFactory(), sha: undefined };
      } catch (repoErr) {
        throw toFriendlyStorageError(repoErr);
      }
    }
    throw toFriendlyStorageError(err);
  }
}

async function mutateJsonStore<S extends { updatedAt: string }, T>(
  filePath: string,
  emptyFactory: () => S,
  parser: (raw: string) => S,
  mutator: (store: S) => { nextStore: S; result: T },
  commitMessage: string
): Promise<{ store: S; result: T }> {
  const config = getStorageConfig();
  const octokit = createOctokit(config.token);

  for (let attempt = 0; attempt <= MAX_CONFLICT_RETRIES; attempt++) {
    const { store, sha } = await readJsonStore(filePath, emptyFactory, parser);
    const cloned = structuredClone(store);

    // Domain validation/not-found errors inside mutator must propagate directly without retry
    const { nextStore, result } = mutator(cloned);
    nextStore.updatedAt = getNowISTIso();

    const serialized = JSON.stringify(nextStore, null, 2) + '\n';
    const contentBase64 = Buffer.from(serialized, 'utf-8').toString('base64');

    try {
      await octokit.repos.createOrUpdateFileContents({
        owner: config.owner,
        repo: config.repo,
        path: filePath,
        message: commitMessage,
        content: contentBase64,
        ...(sha ? { sha } : {}),
        ...(config.branch ? { branch: config.branch } : {}),
      });

      return { store: nextStore, result };
    } catch (err) {
      if (isShaConflictError(err) && attempt < MAX_CONFLICT_RETRIES) {
        const backoffMs = 80 + attempt * 100 + Math.floor(Math.random() * 120);
        await sleep(backoffMs);
        continue;
      }
      throw toFriendlyStorageError(err);
    }
  }

  throw new StorageOperationError(
    'Unable to save changes due to repeated concurrent conflicts. Please try again.',
    409
  );
}

/**
 * Reads the single clients JSON store and its current blob SHA from the private GitHub repository.
 */
export async function readClientStore(): Promise<{
  store: ClientDataStore;
  sha?: string;
}> {
  const { filePath } = getStorageConfig();
  return readJsonStore(filePath, emptyStore, parseStoreJson);
}

/**
 * Optimistic-concurrency read-modify-write for clients & broadcasts JSON store.
 */
export async function mutateClientStore<T>(
  mutator: (
    store: ClientDataStore
  ) => { nextStore: ClientDataStore; result: T },
  commitMessage: string
): Promise<{ store: ClientDataStore; result: T }> {
  const { filePath } = getStorageConfig();
  return mutateJsonStore(
    filePath,
    emptyStore,
    parseStoreJson,
    mutator,
    commitMessage
  );
}

/**
 * Reads the floor managers + admin audit log JSON store from the private GitHub repository.
 */
export async function readFloorManagerStore(): Promise<{
  store: FloorManagerDataStore;
  sha?: string;
}> {
  const { managersFilePath } = getStorageConfig();
  return readJsonStore(
    managersFilePath,
    emptyFloorManagerStore,
    parseFloorManagerStoreJson
  );
}

/**
 * Optimistic-concurrency read-modify-write for floor managers & admin audit log JSON store.
 */
export async function mutateFloorManagerStore<T>(
  mutator: (
    store: FloorManagerDataStore
  ) => { nextStore: FloorManagerDataStore; result: T },
  commitMessage: string
): Promise<{ store: FloorManagerDataStore; result: T }> {
  const { managersFilePath } = getStorageConfig();
  return mutateJsonStore(
    managersFilePath,
    emptyFloorManagerStore,
    parseFloorManagerStoreJson,
    mutator,
    commitMessage
  );
}
