/**
 * Resilient server-side fetch helper for proxying and auth-bridging requests to
 * the FastAPI backend (which may cold-start on Render's free tier).
 */

export function getBackendOrigin(): string {
  return (
    process.env.NEXT_PUBLIC_API_URL?.trim() || 'https://saatraai-api.onrender.com'
  ).replace(/\/+$/, '');
}

const RETRYABLE_GATEWAY_STATUSES = new Set([502, 503, 504]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchBackendWithWakeRetry(
  url: string,
  init: RequestInit,
  options: { deadlineMs?: number; perAttemptMs?: number; retryDelayMs?: number } = {},
): Promise<Response> {
  const deadlineMs = options.deadlineMs ?? 52_000;
  const perAttemptMs = options.perAttemptMs ?? 24_000;
  const retryDelayMs = options.retryDelayMs ?? 2_500;
  const startedAt = Date.now();
  let lastError: unknown = null;

  while (true) {
    const elapsed = Date.now() - startedAt;
    const remaining = deadlineMs - elapsed;
    if (remaining <= 0) break;

    const attemptTimeout = Math.min(perAttemptMs, remaining);
    try {
      const response = await fetch(url, {
        ...init,
        cache: 'no-store',
        signal: AbortSignal.timeout(attemptTimeout),
      });
      if (!RETRYABLE_GATEWAY_STATUSES.has(response.status)) {
        return response;
      }
      const leftAfter = deadlineMs - (Date.now() - startedAt);
      if (leftAfter <= retryDelayMs + 1_500) {
        return response;
      }
      await response.arrayBuffer().catch(() => null);
    } catch (error) {
      lastError = error;
      const leftAfter = deadlineMs - (Date.now() - startedAt);
      if (leftAfter <= retryDelayMs + 1_500) {
        throw error;
      }
    }

    await sleep(retryDelayMs);
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`Backend at ${url} did not become ready within ${deadlineMs}ms.`);
}
