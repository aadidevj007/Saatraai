import { NextRequest, NextResponse } from 'next/server';

const encoder = new TextEncoder();

function hexFromBuffer(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function decodeBase64Url(str: string): string {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return atob(padded);
}

async function verifyAdminToken(token: string): Promise<boolean> {
  if (!token) return false;
  const ADMIN_SECRET = process.env.ADMIN_SECRET ?? 'changeme-set-ADMIN_SECRET-in-env';
  try {
    const decoded = decodeBase64Url(token);
    const lastColon = decoded.lastIndexOf(':');
    if (lastColon <= 0) return false;
    const payload = decoded.slice(0, lastColon);
    const sig = decoded.slice(lastColon + 1);

    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(ADMIN_SECRET),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
    const expected = hexFromBuffer(mac);
    if (sig !== expected) return false;

    const ts = Number(payload.split(':')[1]);
    return Number.isFinite(ts) && Date.now() - ts < 86_400_000;
  } catch {
    return false;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Protect /admin/* routes (but not /admin/login or /api/admin/*)
  if (pathname.startsWith('/admin') && !pathname.startsWith('/admin/login') && !pathname.startsWith('/api/admin')) {
    const token = req.cookies.get('saatraai_admin_session')?.value ?? '';
    const valid = await verifyAdminToken(token);
    if (!valid) {
      const loginUrl = req.nextUrl.clone();
      loginUrl.pathname = '/admin/login';
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*'],
};
