import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceTables,needsProblemCounts,tables} from '../lib/workspace-queries.mjs';
test('simple pages avoid unrelated database queries',()=>{assert.deepEqual(workspaceTables('admin','settings'),['event_settings']);assert.deepEqual(workspaceTables('participant','register'),['event_settings','teams']);assert.deepEqual(workspaceTables('judge','profile'),['event_settings']);});
test('problem selection retains every required table and counts',()=>{assert.deepEqual(workspaceTables('participant','problem-statements'),['event_settings','teams','problem_statements','problem_selections']);assert.equal(needsProblemCounts('participant','problem-statements'),true);assert.equal(needsProblemCounts('judge','history'),false);});
test('leaderboard retains judging and override data',()=>{const selected=workspaceTables('admin','leaderboard');for(const t of ['teams','rounds','round_teams','judge_assignments','evaluations','score_overrides','leaderboard_publications'])assert.ok(selected.includes(t));assert.ok(selected.every(t=>tables.includes(t)));});
test('participant round and submission pages load the team needed to match attendance',()=>{
  for(const section of ['rounds','submissions']){
    assert.ok(workspaceTables('participant',section).includes('teams'));
  }
});
