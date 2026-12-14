import test from 'node:test';
import assert from 'node:assert/strict';
import {affectsWorkspace} from '../lib/realtime-topics.mjs';
test('publication and selection gates reach participants',()=>{assert.equal(affectsWorkspace('participant','problem-statements',['problem_statements']),true);assert.equal(affectsWorkspace('participant','problem-statements',['event_settings']),true);assert.equal(affectsWorkspace('participant','dashboard',['problem_selections']),true);});
test('judge assignments and team eligibility refresh open modules',()=>{assert.equal(affectsWorkspace('judge','rounds',['judge_assignments']),true);assert.equal(affectsWorkspace('participant','rounds',['round_teams']),true);});
test('participant leaderboard refreshes published snapshots, not private scores',()=>{assert.equal(affectsWorkspace('participant','leaderboard',['leaderboard_publications']),true);assert.equal(affectsWorkspace('participant','leaderboard',['score_overrides']),false);});
test('unrelated updates do not refresh the module',()=>assert.equal(affectsWorkspace('participant','register',['evaluations']),false));
test('group invite changes refresh participant pages and admin settings',()=>{
  assert.equal(affectsWorkspace('participant','profile',['registration_group_invites']),true);
  assert.equal(affectsWorkspace('participant','register',['teams']),true);
  assert.equal(affectsWorkspace('admin','settings',['registration_group_invites']),true);
  assert.equal(affectsWorkspace('judge','dashboard',['registration_group_invites']),false);
});
