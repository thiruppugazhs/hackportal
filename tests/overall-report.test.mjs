import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('admin sidebar positions Reports above Settings and Event Library below Settings', () => {
  const navSource = fs.readFileSync(path.join(process.cwd(), 'lib', 'navigation.ts'), 'utf8');
  const adminMatch = navSource.match(/admin:\s*\[([^\n]+)\]/);
  assert.ok(adminMatch, 'admin navigation list should exist');

  const segments = [...adminMatch[1].matchAll(/\['([^']+)'/g)].map((m) => m[1]);
  const reportsIdx = segments.indexOf('reports');
  const settingsIdx = segments.indexOf('settings');
  const libraryIdx = segments.indexOf('event-library');
  assert.ok(reportsIdx >= 0, 'reports segment should be present in admin navigation');
  assert.ok(settingsIdx >= 0, 'settings segment should be present in admin navigation');
  assert.ok(libraryIdx >= 0, 'event-library segment should be present in admin navigation');
  assert.equal(reportsIdx, settingsIdx - 1, 'reports should be directly above settings');
  assert.equal(libraryIdx, settingsIdx + 1, 'event-library should be directly below settings');
  assert.deepEqual(segments.slice(reportsIdx), ['reports', 'settings', 'event-library', 'profile']);
});

test('settings form uses Create event button and migration defines archive/restore RPCs', () => {
  const pageSource = fs.readFileSync(
    path.join(process.cwd(), 'app', '[role]', '[section]', 'page.tsx'),
    'utf8',
  );
  assert.match(pageSource, /<AdminForm action="settings" button="Create event">/);

  const migrationSource = fs.readFileSync(
    path.join(process.cwd(), 'supabase', 'migrations', '021_event_library.sql'),
    'utf8',
  );
  assert.match(migrationSource, /create table if not exists public\.event_library/);
  assert.match(migrationSource, /create or replace function public\.create_library_event/);
  assert.match(migrationSource, /create or replace function public\.set_library_event_status/);
  assert.match(migrationSource, /create or replace function public\.restore_event_snapshot/);
  assert.match(migrationSource, /delete from public\.profiles where role <> 'admin'/);

  // Every DELETE in Event Library migrations must include a WHERE clause for Supabase pg_safeupdate.
  for (const file of ['021_event_library.sql', '023_event_library_safeupdate_fix.sql']) {
    const sql = fs.readFileSync(path.join(process.cwd(), 'supabase', 'migrations', file), 'utf8');
    const bareDeletes = sql.match(/delete\s+from\s+public\.[a-z_]+\s*;/gi) || [];
    assert.deepEqual(bareDeletes, [], `${file} must not contain bare DELETE statements without WHERE`);
  }

  // Event library folders cannot be deleted via UI or server actions.
  const actionsSource = fs.readFileSync(path.join(process.cwd(), 'app', 'actions.ts'), 'utf8');
  assert.doesNotMatch(actionsSource, /deleteCompletedLibraryEvent/);
});

test('reports API supports PDF, CSV, and JSON formats', () => {
  const routeSource = fs.readFileSync(
    path.join(process.cwd(), 'app', 'api', 'reports', 'overall', 'route.ts'),
    'utf8',
  );
  assert.match(routeSource, /'pdf',\s*'csv',\s*'json'/);
  assert.match(routeSource, /application\/pdf/);
  assert.match(routeSource, /text\/csv/);
});
