import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('admin sidebar positions Reports directly above Settings at the bottom', () => {
  const navSource = fs.readFileSync(path.join(process.cwd(), 'lib', 'navigation.ts'), 'utf8');
  const adminMatch = navSource.match(/admin:\s*\[([^\n]+)\]/);
  assert.ok(adminMatch, 'admin navigation list should exist');

  const segments = [...adminMatch[1].matchAll(/\['([^']+)'/g)].map((m) => m[1]);
  const reportsIdx = segments.indexOf('reports');
  const settingsIdx = segments.indexOf('settings');
  assert.ok(reportsIdx >= 0, 'reports segment should be present in admin navigation');
  assert.ok(settingsIdx >= 0, 'settings segment should be present in admin navigation');
  assert.equal(reportsIdx, settingsIdx - 1, 'reports should be directly above settings');
  // Only hidden 'profile' sits after settings
  assert.deepEqual(segments.slice(reportsIdx), ['reports', 'settings', 'profile']);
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
