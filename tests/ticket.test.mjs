import test from 'node:test';
import assert from 'node:assert/strict';
import {signTicketPayload,parseTicketInput} from '../lib/ticket-token.mjs';
import {workspaceTables,tables} from '../lib/workspace-queries.mjs';

const secret='test-ticket-hmac-secret';
const sampleTeamId='11111111-2222-3333-4444-555555555555';

test('signed event ticket QR payload verifies and rejects tampering',()=>{
  const token=signTicketPayload(sampleTeamId,secret);
  assert.ok(token.startsWith('HP1:'));
  assert.deepEqual(parseTicketInput(token,secret),{ok:true,kind:'team_id',teamId:sampleTeamId});
  assert.equal(parseTicketInput(token.slice(0,-1)+(token.endsWith('0')?'1':'0'),secret).ok,false);
  assert.equal(parseTicketInput(token,'wrong-secret').ok,false);
});

test('manual registration ID lookup parses HACK codes and rejects invalid input',()=>{
  assert.deepEqual(parseTicketInput('HACK-0042',secret),{ok:true,kind:'team_number',number:42});
  assert.deepEqual(parseTicketInput('hack-7',secret),{ok:true,kind:'team_number',number:7});
  assert.equal(parseTicketInput('not-a-ticket',secret).ok,false);
  assert.equal(parseTicketInput('',secret).ok,false);
});

test('admin and attendance marker modules include team_attendance',()=>{
  for(const [role,section] of [['admin','attendance'],['attendance','teams'],['attendance','attendance']]){
    const selected=workspaceTables(role,section);
    assert.ok(selected.includes('team_attendance'));
    assert.ok(selected.includes('teams'));
    assert.ok(selected.every(t=>tables.includes(t)));
  }
});
