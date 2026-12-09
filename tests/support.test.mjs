import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_AVATAR_MIME_TYPES,
  MAX_AVATAR_BYTES,
  SUPPORT_CATEGORIES,
  isValidSupportStatus,
  supportCategoryLabel,
  supportStatusLabel,
  validateAdminName,
  validateAvatarFile,
  validateNewSupportTicket,
  validateSupportReply,
} from '../lib/support.mjs';
import {tables, workspaceTables} from '../lib/workspace-queries.mjs';
import {affectsWorkspace} from '../lib/realtime-topics.mjs';

const SAMPLE_UUID = '11111111-2222-3333-4444-555555555555';

test('validateNewSupportTicket validates subject, category, and message', () => {
  assert.ok(validateNewSupportTicket({subject: 'Hi', category: 'general', message: 'Help me'}).error);
  assert.ok(validateNewSupportTicket({subject: 'Submission issue', category: 'unknown', message: 'Cannot upload zip'}).error);
  assert.ok(validateNewSupportTicket({subject: 'Submission issue', category: 'submission', message: 'No'}).error);

  const ok = validateNewSupportTicket({
    subject: '  Cannot upload Round 2 file  ',
    category: 'SUBMISSION',
    message: '  Getting an error when uploading our pitch deck PDF.  ',
  });
  assert.equal(ok.error, undefined);
  assert.deepEqual(ok.data, {
    subject: 'Cannot upload Round 2 file',
    category: 'submission',
    message: 'Getting an error when uploading our pitch deck PDF.',
  });
});

test('validateSupportReply validates ticket UUID and message body', () => {
  assert.ok(validateSupportReply({ticketId: 'not-a-uuid', message: 'Hello'}).error);
  assert.ok(validateSupportReply({ticketId: SAMPLE_UUID, message: '   '}).error);
  const ok = validateSupportReply({ticketId: SAMPLE_UUID, message: 'Thanks for the quick help!'});
  assert.equal(ok.error, undefined);
  assert.deepEqual(ok.data, {ticketId: SAMPLE_UUID, message: 'Thanks for the quick help!'});
});

test('validateAdminName trims whitespace and enforces length bounds', () => {
  assert.ok(validateAdminName('A').error);
  assert.ok(validateAdminName('   ').error);
  assert.ok(validateAdminName('a'.repeat(101)).error);
  assert.deepEqual(validateAdminName('  Priya   Sharma  '), {data: 'Priya Sharma'});
});

test('validateAvatarFile accepts valid images up to 2 MB and rejects others', () => {
  for (const mime of ALLOWED_AVATAR_MIME_TYPES) {
    const res = validateAvatarFile({type: mime, size: 120_000});
    assert.equal(res.error, undefined);
    assert.ok(res.data?.ext);
  }
  assert.ok(validateAvatarFile({type: 'image/svg+xml', size: 1000}).error);
  assert.ok(validateAvatarFile({type: 'application/pdf', size: 1000}).error);
  assert.ok(validateAvatarFile({type: 'image/png', size: 0}).error);
  assert.ok(validateAvatarFile({type: 'image/png', size: MAX_AVATAR_BYTES + 1}).error);
});

test('support labels and status checks work consistently', () => {
  assert.equal(SUPPORT_CATEGORIES.length, 6);
  assert.equal(supportCategoryLabel('judging'), 'Judging & scores');
  assert.equal(supportCategoryLabel('unknown'), 'General query');
  assert.equal(supportStatusLabel('open'), 'Open');
  assert.equal(supportStatusLabel('replied'), 'Replied');
  assert.equal(supportStatusLabel('resolved'), 'Resolved');
  assert.equal(isValidSupportStatus('resolved'), true);
  assert.equal(isValidSupportStatus('closed'), false);
});

test('support routes load required workspace tables and react to realtime support events', () => {
  const adminTables = workspaceTables('admin', 'support');
  const participantTables = workspaceTables('participant', 'support');

  for (const t of ['support_tickets', 'support_messages', 'profiles', 'teams']) {
    assert.ok(adminTables.includes(t));
    assert.ok(tables.includes(t));
  }
  for (const t of ['support_tickets', 'support_messages', 'teams']) {
    assert.ok(participantTables.includes(t));
  }
  assert.equal(affectsWorkspace('admin', 'support', ['support_messages']), true);
  assert.equal(affectsWorkspace('participant', 'support', ['support_tickets']), true);
  assert.equal(affectsWorkspace('participant', 'register', ['support_messages']), false);
});
