import test from 'node:test';
import assert from 'node:assert/strict';
import {validateFeedbackSubmission,analyzeFeedbacks,difficultyLabel} from '../lib/feedback.mjs';
import {workspaceTables,tables} from '../lib/workspace-queries.mjs';

test('feedback submission validation requires all five fields',()=>{
  const valid=validateFeedbackSubmission({
    roundId:'11111111-1111-4111-8111-111111111111',
    problem_rating:5,
    difficulty_level:'moderate',
    judge_rating:4,
    hackathon_rating:5,
    platform_rating:5,
    comments:'Great round!',
  });
  assert.equal(valid.ok,true);
  if(valid.ok){
    assert.equal(valid.data.problem_rating,5);
    assert.equal(valid.data.difficulty_level,'moderate');
    assert.equal(valid.data.comments,'Great round!');
  }

  // Missing difficulty level or out-of-range rating is rejected
  assert.equal(validateFeedbackSubmission({
    roundId:'11111111-1111-4111-8111-111111111111',
    problem_rating:5,
    difficulty_level:'',
    judge_rating:4,
    hackathon_rating:5,
    platform_rating:5,
  }).ok,false);

  assert.equal(validateFeedbackSubmission({
    roundId:'11111111-1111-4111-8111-111111111111',
    problem_rating:0,
    difficulty_level:'hard',
    judge_rating:4,
    hackathon_rating:5,
    platform_rating:5,
  }).ok,false);
});

test('analyzeFeedbacks computes category averages, difficulty split, round trends, and insights',()=>{
  const rounds=[
    {id:'r1',name:'Round 1',position:1},
    {id:'r2',name:'Round 2',position:2},
  ];
  const feedbacks=[
    {id:'f1',round_id:'r1',team_id:'t1',problem_rating:4,difficulty_level:'moderate',judge_rating:5,hackathon_rating:4,platform_rating:5,comments:'Smooth'},
    {id:'f2',round_id:'r1',team_id:'t2',problem_rating:3,difficulty_level:'hard',judge_rating:4,hackathon_rating:4,platform_rating:5,comments:'Challenging'},
    {id:'f3',round_id:'r2',team_id:'t1',problem_rating:5,difficulty_level:'moderate',judge_rating:5,hackathon_rating:5,platform_rating:5,comments:'Loved it'},
  ];

  const analysis=analyzeFeedbacks(feedbacks,rounds);
  assert.equal(analysis.totalResponses,3);
  assert.equal(analysis.strongestCategory?.key,'platform_rating');
  assert.equal(analysis.strongestCategory?.average,5);
  assert.equal(analysis.dominantDifficulty?.key,'moderate');
  assert.equal(analysis.dominantDifficulty?.count,2);
  assert.equal(analysis.dominantDifficulty?.percent,67);
  assert.equal(analysis.byRound.length,2);
  assert.equal(analysis.byRound[0].roundName,'Round 1');
  assert.equal(analysis.byRound[1].roundName,'Round 2');
  assert.ok(analysis.byRound[1].average>analysis.byRound[0].average);
  assert.ok(analysis.highlights.length>=3);
  assert.equal(difficultyLabel('very_hard'),'Very Hard');
});

test('admin feedbacks workspace includes round_feedbacks table',()=>{
  const selected=workspaceTables('admin','feedbacks');
  assert.ok(selected.includes('round_feedbacks'));
  assert.ok(selected.includes('rounds'));
  assert.ok(selected.includes('teams'));
  assert.ok(selected.every(t=>tables.includes(t)));
});
