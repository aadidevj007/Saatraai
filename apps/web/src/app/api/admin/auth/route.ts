import { NextRequest, NextResponse } from 'next/server';
import { isAdminSecretConfigured, signAdminToken, verifyAdminToken } from '@/lib/auth/admin-session';

const ADMIN_USERNAME = process.env.ADMIN_USERNAME ?? '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? '';
const ADMIN_SECRET = process.env.ADMIN_SECRET?.trim();

export async function POST(req: NextRequest) {
  if (!ADMIN_USERNAME || !ADMIN_PASSWORD || !isAdminSecretConfigured(ADMIN_SECRET)) {
    return NextResponse.json({ error: 'Admin authentication is not configured on this deployment.' }, { status: 503 });
  }
  const body = await req.json().catch(() => ({})) as { username?: string; password?: string };
  if (body.username !== ADMIN_USERNAME || body.password !== ADMIN_PASSWORD) {
    return NextResponse.json({ error: 'Invalid credentials.' }, { status: 401 });
  }
  const token = signAdminToken(ADMIN_USERNAME, ADMIN_SECRET);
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
  return NextResponse.json({ authenticated: verifyAdminToken(token, ADMIN_SECRET) });
}
