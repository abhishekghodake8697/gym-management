if (typeof window !== 'undefined') {
  throw new Error('error-log must only run on the server.');
}

function redactSensitiveText(input: string): string {
  return input
    .replace(/github_pat_[A-Za-z0-9_]+/g, '[REDACTED_TOKEN]')
    .replace(/gh[pousr]_[A-Za-z0-9_]+/g, '[REDACTED_TOKEN]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}/g, '[REDACTED_HASH]');
}

/**
 * Logs internal failures on the server without exposing tokens, credentials,
 * or client data, and without forwarding internal details to the browser.
 */
export function logServerError(context: string, err: unknown): void {
  const status =
    err && typeof err === 'object' && 'status' in err
      ? ` (status ${String((err as { status?: unknown }).status)})`
      : '';
  const name = err instanceof Error ? err.name : 'UnknownError';
  const rawMessage =
    err instanceof Error ? err.message : 'Unexpected internal failure';
  const safeMessage = redactSensitiveText(rawMessage).slice(0, 300);

  console.error(`[Tungsten Fitness] ${context}${status} [${name}]: ${safeMessage}`);
}
