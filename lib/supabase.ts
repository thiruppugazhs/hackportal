import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import {
  SESSION_DURATION_MS,
  SESSION_DURATION_SECONDS,
  SESSION_EXP_COOKIE,
  isSessionExpired,
  remainingSessionSeconds,
  withPersistentCookieOptions,
} from '@/lib/session-cookie.mjs';

const isProd = process.env.NODE_ENV === 'production';

export const db = cache(async function db() {
  const jar = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('Configure Supabase in .env.local');
  const remaining = remainingSessionSeconds(jar.get(SESSION_EXP_COOKIE)?.value);
  const cookieTtl = remaining > 0 ? remaining : SESSION_DURATION_SECONDS;
  return createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(items: { name: string; value: string; options: CookieOptions }[]) {
        try {
          items.forEach(({ name, value, options }) =>
            jar.set(name, value, withPersistentCookieOptions(value, options, cookieTtl, isProd)),
          );
        } catch {}
      },
    },
  });
});

export async function stampDailySession() {
  try {
    const jar = await cookies();
    jar.set(SESSION_EXP_COOKIE, String(Date.now() + SESSION_DURATION_MS), {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: SESSION_DURATION_SECONDS,
      secure: isProd,
    });
  } catch {}
}

export async function clearDailySession() {
  try {
    const jar = await cookies();
    jar.set(SESSION_EXP_COOKIE, '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
      secure: isProd,
    });
  } catch {}
}

export function adminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export const roleHome = (role: string) =>
  role === 'attendance' ? '/attendance/attendance' : '/' + role + '/dashboard';

export async function getSignedInProfile() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return null;
  }
  const jar = await cookies();
  if (isSessionExpired(jar.get(SESSION_EXP_COOKIE)?.value)) return null;
  const client = await db();
  const { data, error } = await client.auth.getClaims();
  const id = data?.claims?.sub;
  if (error || !id) return null;
  const { data: profile } = await client.from('profiles').select('*').eq('id', id).single();
  if (!profile?.active) return null;
  if (profile.role === 'participant' && !profile.email_verified) return null;
  return { client, user: { id }, profile };
}

export const authorize = cache(async function authorize(role?: string) {
  const jar = await cookies();
  const client = await db();
  if (isSessionExpired(jar.get(SESSION_EXP_COOKIE)?.value)) {
    try {
      await client.auth.signOut();
      await clearDailySession();
    } catch {}
    redirect('/login?message=Your+daily+session+expired.+Please+sign+in+again.');
  }
  const { data, error } = await client.auth.getClaims();
  const id = data?.claims?.sub;
  if (error || !id) redirect('/login');
  const user = { id };
  const { data: profile } = await client.from('profiles').select('*').eq('id', id).single();
  if (!profile?.active) redirect('/login?error=Account+unavailable');
  if (profile.role === 'participant' && !profile.email_verified)
    redirect('/login?error=Email+verification+required');
  if (role && profile.role !== role) redirect(roleHome(profile.role));
  return { client, user, profile };
});
