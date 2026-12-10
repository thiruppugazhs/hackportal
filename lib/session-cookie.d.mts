import type {CookieOptions} from '@supabase/ssr';

export const SESSION_DURATION_SECONDS: number;
export const SESSION_DURATION_MS: number;
export const SESSION_EXP_COOKIE: string;

export function remainingSessionSeconds(expRaw?: string | null, nowMs?: number): number;
export function isSessionExpired(expRaw?: string | null, nowMs?: number): boolean;
export function withPersistentCookieOptions(
  value: string,
  options?: CookieOptions,
  maxAgeSeconds?: number,
  isProd?: boolean,
): CookieOptions;
