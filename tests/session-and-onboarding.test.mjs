import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SESSION_DURATION_MS,
  SESSION_DURATION_SECONDS,
  isSessionExpired,
  remainingSessionSeconds,
  withPersistentCookieOptions,
} from '../lib/session-cookie.mjs';

test('one-time login session persists for 24 hours and expires after 1 day', () => {
  assert.equal(SESSION_DURATION_SECONDS, 86_400);
  const now = 1_700_000_000_000;
  const futureExp = String(now + SESSION_DURATION_MS);
  assert.equal(isSessionExpired(futureExp, now), false);
  assert.equal(remainingSessionSeconds(futureExp, now), 86_400);

  const halfDayLater = now + 12 * 3_600_000;
  assert.equal(isSessionExpired(futureExp, halfDayLater), false);
  assert.equal(remainingSessionSeconds(futureExp, halfDayLater), 43_200);

  const afterOneDay = now + SESSION_DURATION_MS + 1000;
  assert.equal(isSessionExpired(futureExp, afterOneDay), true);
  assert.equal(remainingSessionSeconds(futureExp, afterOneDay), 0);
});

test('withPersistentCookieOptions assigns 24h maxAge for active cookies and preserves deletion', () => {
  const active = withPersistentCookieOptions('token-value', {httpOnly: true}, 43_200, true);
  assert.equal(active.maxAge, 43_200);
  assert.equal(active.path, '/');
  assert.equal(active.sameSite, 'lax');
  assert.equal(active.secure, true);
  assert.equal(active.expires, undefined);

  const cleared = withPersistentCookieOptions('', {httpOnly: true}, 43_200, true);
  assert.equal(cleared.maxAge, 0);
});

test('onboarding migration filters pre-signup notifications and tracks welcome_seen_at', () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), 'supabase', 'migrations', '022_onboarding_and_session.sql'),
    'utf8',
  );
  assert.match(sql, /add column if not exists welcome_seen_at timestamptz/);
  assert.match(sql, /created_at >= \(select p\.created_at from public\.profiles p where p\.id = auth\.uid\(\)\)/);
});
