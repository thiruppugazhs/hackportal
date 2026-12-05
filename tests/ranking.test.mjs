import test from 'node:test';
import assert from 'node:assert/strict';
import {rank,calculate} from '../lib/ranking.mjs';
test('shared ranks for ties',()=>assert.deepEqual(rank([{name:'A',score:90},{name:'B',score:90},{name:'C',score:80}]).map(x=>x.rank),[1,1,3]));
const teams=[{id:'t',number:1,name:'Team',status:'approved'}],rounds=[{id:'r',name:'Round'}],eligible=[{round_id:'r',team_id:'t'}],assignments=[{round_id:'r',judge_id:'a'},{round_id:'r',judge_id:'b'}];
const evals=[{round_id:'r',team_id:'t',marks:80,submitted:true},{round_id:'r',team_id:'t',marks:100,submitted:true}];
test('averages judges',()=>assert.equal(calculate(teams,rounds,eligible,assignments,evals,[])[0].score,90));
test('drafts not counted; provisional round only',()=>{assert.equal(calculate(teams,rounds,eligible,assignments,[evals[0]],[]).length,0);assert.equal(calculate(teams,rounds,eligible,assignments,[evals[0]],[],'r')[0].provisional,true);});
test('override preserves source evaluations',()=>{const rows=calculate(teams,rounds,eligible,assignments,evals,[{round_id:'r',team_id:'t',marks:95}]);assert.equal(rows[0].score,95);assert.equal(rows[0].scores[0].average,90);});
