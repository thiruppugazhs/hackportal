import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {TEAM_AVATARS,DEFAULT_TEAM_AVATAR,isValidTeamAvatar,getTeamAvatar} from '../lib/team-avatars.mjs';
import {validateRegistration} from '../lib/registration-validation.mjs';
import {leaderboardRoster,leaderboardSnapshot} from '../lib/ranking.mjs';

test('all 20 unique animal avatar PNG assets exist in public/avatars',()=>{
  assert.equal(TEAM_AVATARS.length,20);
  const ids=new Set(TEAM_AVATARS.map(a=>a.id));
  assert.equal(ids.size,20);
  for(const avatar of TEAM_AVATARS){
    assert.equal(isValidTeamAvatar(avatar.id),true);
    const filePath=path.join(process.cwd(),'public',avatar.src.replace(/^\//,''));
    const stat=fs.statSync(filePath);
    assert.ok(stat.size>1000,`Expected valid PNG for ${avatar.id}`);
  }
  assert.equal(isValidTeamAvatar('not-an-animal'),false);
  assert.equal(getTeamAvatar('unknown').id,DEFAULT_TEAM_AVATAR);
  assert.equal(getTeamAvatar('fox').id,'fox');
});

test('registration validation saves selected avatar and rejects invalid avatar ids',()=>{
  const base={
    name:'Code Foxes',
    kind:'individual',
    members:[{
      name:'Aarav Sharma',email:'aarav@example.com',phone:'9876543210',
      college:'MIT',department:'CSE',year:'3',roll:'21CS001',
    }],
  };
  const valid=validateRegistration({...base,avatar:'fox'});
  assert.equal(valid.ok,true);
  assert.equal(valid.data.avatar,'fox');

  const defaulted=validateRegistration(base);
  assert.equal(defaulted.ok,true);
  assert.equal(defaulted.data.avatar,DEFAULT_TEAM_AVATAR);

  const invalid=validateRegistration({...base,avatar:'dragon'});
  assert.equal(invalid.ok,false);
  assert.ok(invalid.fields.avatar);
});

test('leaderboard roster and published snapshots carry each team avatar',()=>{
  const teams=[
    {id:'t1',number:1,name:'Foxes',status:'approved',avatar:'fox'},
    {id:'t2',number:2,name:'Pandas',status:'approved',avatar:'panda'},
  ];
  const rounds=[{id:'r1',name:'Round 1',position:1,published:true}];
  const roster=leaderboardRoster(
    teams,rounds,
    [{round_id:'r1',team_id:'t1'}],
    [{round_id:'r1',judge_id:'j1'}],
    [{round_id:'r1',team_id:'t1',judge_id:'j1',marks:92,submitted:true}],
    [],
  );
  assert.equal(roster[0].avatar,'fox');
  assert.equal(roster[1].avatar,'panda');
  const snapshot=leaderboardSnapshot(roster,rounds,'overall');
  assert.equal(snapshot[0].avatar,'fox');
  assert.equal(snapshot[1].avatar,'panda');
});
