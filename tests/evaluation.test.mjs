import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMarks,evaluationError} from '../lib/evaluation-validation.mjs';
import {calculate} from '../lib/ranking.mjs';
test('judge can enter zero and decimal marks',()=>{assert.deepEqual(validateMarks('0',100),{ok:true,marks:0});assert.deepEqual(validateMarks('89.5',100),{ok:true,marks:89.5});});
test('empty, negative and excessive marks are rejected',()=>{for(const s of ['','-1','101','abc'])assert.equal(validateMarks(s,100).ok,false);});
test('closed evaluation has readable feedback',()=>assert.match(evaluationError({message:'Evaluation closed or invalid score'}),/closed/));
test('submitted judge marks enter round and overall ranking',()=>{const t=[{id:'t',number:1,name:'Team',status:'approved'}],r=[{id:'r',name:'Round'}],eligible=[{team_id:'t',round_id:'r'}],assigned=[{round_id:'r',judge_id:'j'}],marks=[{team_id:'t',round_id:'r',judge_id:'j',marks:77,submitted:true}];assert.equal(calculate(t,r,eligible,assigned,marks,[],'r')[0].score,77);assert.equal(calculate(t,r,eligible,assigned,marks,[])[0].score,77);});
