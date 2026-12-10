import {createServerClient, type CookieOptions} from '@supabase/ssr';
import {NextResponse, type NextRequest} from 'next/server';
import {
  SESSION_DURATION_SECONDS,
  SESSION_EXP_COOKIE,
  isSessionExpired,
  remainingSessionSeconds,
  withPersistentCookieOptions,
} from '@/lib/session-cookie.mjs';

const isProd = process.env.NODE_ENV === 'production';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({request});
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;

  const expRaw = request.cookies.get(SESSION_EXP_COOKIE)?.value;
  const expired = isSessionExpired(expRaw);
  const remaining = remainingSessionSeconds(expRaw);
  const cookieTtl = remaining > 0 ? remaining : SESSION_DURATION_SECONDS;

  const client = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(items: {name: string; value: string; options: CookieOptions}[]) {
        items.forEach(({name, value}) => request.cookies.set(name, value));
        response = NextResponse.next({request});
        items.forEach(({name, value, options}) =>
          response.cookies.set(
            name,
            value,
            withPersistentCookieOptions(value, options, cookieTtl, isProd),
          ),
        );
      },
    },
  });

  if (expired) {
    await client.auth.signOut();
    response.cookies.set(SESSION_EXP_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      secure: isProd,
    });
    return response;
  }

  // Refresh the auth token when needed so a one-time login stays valid for 24 hours across tab closes.
  const hasAuthCookie = request.cookies.getAll().some((c) => c.name.startsWith('sb-'));
  if (hasAuthCookie) {
    await client.auth.getUser();
  }

  return response;
}

export const config = {
  matcher: [
    '/',
    '/login',
    '/signup',
    '/admin/:path*',
    '/judge/:path*',
    '/participant/:path*',
    '/attendance/:path*',
    '/api/:path*',
    '/reset-password',
  ],
};
