import test from 'node:test';
import assert from 'node:assert/strict';
import {validateMarks,evaluationError,parseJudgeLimit,isJudgeLimitReached} from '../lib/evaluation-validation.mjs';
import {calculate,roundScores} from '../lib/ranking.mjs';
test('judge can enter zero and decimal marks',()=>{assert.deepEqual(validateMarks('0',100),{ok:true,marks:0});assert.deepEqual(validateMarks('89.5',100),{ok:true,marks:89.5});});
test('empty, negative and excessive marks are rejected',()=>{for(const s of ['','-1','101','abc'])assert.equal(validateMarks(s,100).ok,false);});
test('closed evaluation has readable feedback',()=>assert.match(evaluationError({message:'Evaluation closed or invalid score'}),/closed/));
test('submitted judge marks enter round and overall ranking',()=>{const t=[{id:'t',number:1,name:'Team',status:'approved'}],r=[{id:'r',name:'Round'}],eligible=[{team_id:'t',round_id:'r'}],assigned=[{round_id:'r',judge_id:'j'}],marks=[{team_id:'t',round_id:'r',judge_id:'j',marks:77,submitted:true}];assert.equal(calculate(t,r,eligible,assigned,marks,[],'r')[0].score,77);assert.equal(calculate(t,r,eligible,assigned,marks,[])[0].score,77);});

test('judge limit validation and enforcement block extra judges once limit is reached',()=>{
  assert.deepEqual(parseJudgeLimit(''),{ok:true,judgeLimit:null});
  assert.deepEqual(parseJudgeLimit('1'),{ok:true,judgeLimit:1});
  assert.deepEqual(parseJudgeLimit('3'),{ok:true,judgeLimit:3});
  for(const bad of ['0','-2','1.5','abc']) assert.equal(parseJudgeLimit(bad).ok,false);

  // Limit 1: once 1 other judge submitted, remaining judges are blocked; submitting judge can still update own marks
  assert.equal(isJudgeLimitReached({judgeLimit:1,otherSubmittedCount:0,judgeAlreadySubmitted:false}),false);
  assert.equal(isJudgeLimitReached({judgeLimit:1,otherSubmittedCount:1,judgeAlreadySubmitted:false}),true);
  assert.equal(isJudgeLimitReached({judgeLimit:1,otherSubmittedCount:0,judgeAlreadySubmitted:true}),false);
  assert.equal(isJudgeLimitReached({judgeLimit:1,otherSubmittedCount:1,judgeAlreadySubmitted:true}),false);

  // Limit 2: 2nd judge allowed, 3rd judge blocked
  assert.equal(isJudgeLimitReached({judgeLimit:2,otherSubmittedCount:1,judgeAlreadySubmitted:false}),false);
  assert.equal(isJudgeLimitReached({judgeLimit:2,otherSubmittedCount:2,judgeAlreadySubmitted:false}),true);

  // No limit: never blocked
  assert.equal(isJudgeLimitReached({judgeLimit:null,otherSubmittedCount:5,judgeAlreadySubmitted:false}),false);

  assert.match(evaluationError({message:'Judge limit reached'}),/maximum number of judges/i);
});

test('round judge_limit completes team score once required number of assigned judges evaluate',()=>{
  const teams=[{id:'t1',number:1,name:'Alpha',status:'approved'}];
  const fiveJudges=['j1','j2','j3','j4','j5'].map(judge_id=>({round_id:'r1',judge_id}));
  const eligible=[{round_id:'r1',team_id:'t1'}];

  // 5 judges assigned, judge_limit = 1: 1 judge submitting marks completes the round score
  const rLimit1=[{id:'r1',name:'Round 1',judge_limit:1}];
  const oneEval=[{round_id:'r1',team_id:'t1',judge_id:'j3',marks:88,submitted:true}];
  const [score1]=roundScores(rLimit1,eligible,fiveJudges,oneEval);
  assert.equal(score1.expected,1);
  assert.equal(score1.evaluated,1);
  assert.equal(score1.complete,true);
  assert.equal(calculate(teams,rLimit1,eligible,fiveJudges,oneEval,[])[0].score,88);

  // 5 judges assigned, judge_limit = 2: incomplete after 1 judge, complete and averaged after 2 judges
  const rLimit2=[{id:'r1',name:'Round 1',judge_limit:2}];
  assert.equal(calculate(teams,rLimit2,eligible,fiveJudges,oneEval,[]).length,0);
  const twoEvals=[...oneEval,{round_id:'r1',team_id:'t1',judge_id:'j5',marks:92,submitted:true}];
  const [score2]=roundScores(rLimit2,eligible,fiveJudges,twoEvals);
  assert.equal(score2.expected,2);
  assert.equal(score2.evaluated,2);
  assert.equal(score2.complete,true);
  assert.equal(calculate(teams,rLimit2,eligible,fiveJudges,twoEvals,[])[0].score,90);
});
