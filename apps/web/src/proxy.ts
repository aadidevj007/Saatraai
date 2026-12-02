import { NextRequest, NextResponse } from 'next/server';
import { verifyAdminToken } from '@/lib/auth/admin-session';

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const isAdminLogin = pathname === '/admin/login' || pathname.startsWith('/admin/login/');

  if (pathname.startsWith('/admin') && !isAdminLogin) {
    const token = req.cookies.get('saatraai_admin_session')?.value ?? '';
    if (!verifyAdminToken(token, process.env.ADMIN_SECRET)) {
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
