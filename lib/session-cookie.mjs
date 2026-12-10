export const SESSION_DURATION_SECONDS = 60 * 60 * 24; // 24 hours (1 day)
export const SESSION_DURATION_MS = SESSION_DURATION_SECONDS * 1000;
export const SESSION_EXP_COOKIE = 'hp_session_exp';

export function remainingSessionSeconds(expRaw, nowMs = Date.now()) {
  if (!expRaw) return SESSION_DURATION_SECONDS;
  const parsed = Number(expRaw);
  if (!Number.isFinite(parsed) || parsed <= 0) return SESSION_DURATION_SECONDS;
  const diffMs = parsed - nowMs;
  if (diffMs <= 0) return 0;
  return Math.min(SESSION_DURATION_SECONDS, Math.max(1, Math.floor(diffMs / 1000)));
}

export function isSessionExpired(expRaw, nowMs = Date.now()) {
  if (!expRaw) return false;
  const parsed = Number(expRaw);
  if (!Number.isFinite(parsed) || parsed <= 0) return false;
  return parsed <= nowMs;
}

export function withPersistentCookieOptions(value, options = {}, maxAgeSeconds = SESSION_DURATION_SECONDS, isProd = false) {
  const isDeleting = value === '' || options?.maxAge === 0;
  if (isDeleting) {
    return {
      ...options,
      path: options?.path ?? '/',
      maxAge: 0,
    };
  }
  const safeMaxAge =
    typeof maxAgeSeconds === 'number' && maxAgeSeconds > 0
      ? Math.min(SESSION_DURATION_SECONDS, Math.floor(maxAgeSeconds))
      : SESSION_DURATION_SECONDS;
  const next = {
    ...options,
    path: options?.path ?? '/',
    sameSite: options?.sameSite ?? 'lax',
    maxAge: safeMaxAge,
  };
  if (isProd && next.secure === undefined) next.secure = true;
  delete next.expires;
  return next;
}
