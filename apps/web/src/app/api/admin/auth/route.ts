import { NextRequest, NextResponse } from 'next/server';
import { createHmac } from 'crypto';

const ADMIN_USERNAME = process.env.ADMIN_USERNAME ?? '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? '';
const ADMIN_SECRET   = process.env.ADMIN_SECRET ?? 'changeme-set-ADMIN_SECRET-in-env';

function signToken(username: string): string {
  const payload = `${username}:${Date.now()}`;
  const sig = createHmac('sha256', ADMIN_SECRET).update(payload).digest('hex');
  return Buffer.from(`${payload}:${sig}`).toString('base64url');
}

export function verifyAdminToken(token: string): boolean {
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const lastColon = decoded.lastIndexOf(':');
    const payload = decoded.slice(0, lastColon);
    const sig = decoded.slice(lastColon + 1);
    const expected = createHmac('sha256', ADMIN_SECRET).update(payload).digest('hex');
    if (sig !== expected) return false;
    // token valid for 24 hours
    const ts = Number(payload.split(':')[1]);
    return Date.now() - ts < 86_400_000;
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  if (!ADMIN_USERNAME || !ADMIN_PASSWORD) {
    return NextResponse.json({ error: 'Admin credentials are not configured on this deployment.' }, { status: 503 });
  }
  const body = await req.json().catch(() => ({})) as { username?: string; password?: string };
  if (body.username !== ADMIN_USERNAME || body.password !== ADMIN_PASSWORD) {
    return NextResponse.json({ error: 'Invalid credentials.' }, { status: 401 });
  }
  const token = signToken(ADMIN_USERNAME);
  const res = NextResponse.json({ ok: true });
  res.cookies.set('saatraai_admin_session', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 86400,
    path: '/',
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete('saatraai_admin_session');
  return res;
}

export async function GET(req: NextRequest) {
  const token = req.cookies.get('saatraai_admin_session')?.value ?? '';
  return NextResponse.json({ authenticated: verifyAdminToken(token) });
}
