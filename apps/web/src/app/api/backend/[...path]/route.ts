/**
 * Resilient same-origin proxy to the SAATRAAI FastAPI backend.
 * Keeps requests alive and retries Render's waking gateway within Vercel's
 * serverless timeout instead of failing immediately with edge 502s.
 */

import { NextRequest, NextResponse } from 'next/server';

import { fetchBackendWithWakeRetry, getBackendOrigin } from '@/lib/server/backend-fetch';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const STRIPPED_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'accept-encoding',
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'content-encoding',
  'content-length',
]);

async function proxy(
  request: NextRequest,
  context: { params: Promise<{ path?: string[] }> },
): Promise<NextResponse> {
  const { path = [] } = await context.params;
  const targetPath = path.map((segment) => encodeURIComponent(segment)).join('/');
  const query = request.nextUrl.search;
  const targetUrl = `${getBackendOrigin()}/${targetPath}${query}`;

  const forwardHeaders = new Headers();
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (STRIPPED_REQUEST_HEADERS.has(lower) || lower.startsWith('x-vercel-') || lower.startsWith('x-forwarded-')) {
      return;
    }
    forwardHeaders.set(key, value);
  });

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  const body = hasBody ? await request.arrayBuffer() : undefined;

  try {
    const upstream = await fetchBackendWithWakeRetry(
      targetUrl,
      {
        method: request.method,
        headers: forwardHeaders,
        body: body && body.byteLength > 0 ? body : undefined,
        redirect: 'manual',
      },
      {
        perAttemptMs: hasBody ? 55_000 : 24_000,
        deadlineMs: 56_000,
      },
    );

    const responseHeaders = new Headers();
    upstream.headers.forEach((value, key) => {
      if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
        responseHeaders.set(key, value);
      }
    });

    const responseBody = upstream.status === 204 ? null : await upstream.arrayBuffer();
    return new NextResponse(responseBody, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: 'BACKEND_UNAVAILABLE',
        detail:
          error instanceof Error
            ? `SAATRAAI API is waking up or unreachable (${error.message}). Retry shortly.`
            : 'SAATRAAI API is waking up or unreachable. Retry shortly.',
      },
      { status: 503 },
    );
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
export const OPTIONS = proxy;
