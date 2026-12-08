import test from 'node:test';
import assert from 'node:assert/strict';
import {rank,calculate,leaderboardRoster,roundScores,leaderboardSnapshot,leaderboardTable,publishedLeaderboardRounds} from '../lib/ranking.mjs';
test('shared ranks for ties',()=>assert.deepEqual(rank([{name:'A',score:90},{name:'B',score:90},{name:'C',score:80}]).map(x=>x.rank),[1,1,3]));
const teams=[{id:'t',number:1,name:'Team',status:'approved'}],rounds=[{id:'r',name:'Round'}],eligible=[{round_id:'r',team_id:'t'}],assignments=[{round_id:'r',judge_id:'a'},{round_id:'r',judge_id:'b'}];
const evals=[{round_id:'r',team_id:'t',judge_id:'a',marks:80,submitted:true},{round_id:'r',team_id:'t',judge_id:'b',marks:100,submitted:true}];
test('averages judges',()=>assert.equal(calculate(teams,rounds,eligible,assignments,evals,[])[0].score,90));
test('drafts not counted; provisional round only',()=>{assert.equal(calculate(teams,rounds,eligible,assignments,[evals[0]],[]).length,0);assert.equal(calculate(teams,rounds,eligible,assignments,[evals[0]],[],'r')[0].provisional,true);});
test('override preserves source evaluations',()=>{const rows=calculate(teams,rounds,eligible,assignments,evals,[{round_id:'r',team_id:'t',marks:95}]);assert.equal(rows[0].score,95);assert.equal(rows[0].scores[0].average,90);});

test('averages each round by its judge count and adds the round scores overall',()=>{
  const bothRounds=[...rounds,{id:'r2',name:'Round 2'}];
  const bothEligible=[...eligible,{round_id:'r2',team_id:'t'}];
  const judges=[...assignments,{round_id:'r2',judge_id:'a'}];
  const scores=[
    {...evals[0],marks:19},{...evals[1],marks:15},
    {round_id:'r2',team_id:'t',judge_id:'a',marks:12,submitted:true},
  ];
  assert.deepEqual(roundScores(bothRounds,bothEligible,judges,scores).map(round=>round.average),[17,12]);
  assert.equal(calculate(teams,bothRounds,bothEligible,judges,scores,[])[0].score,29);
});

test('round averages count only submitted evaluations from assigned judges',()=>{
  const scores=[
    {...evals[0],marks:19},{...evals[1],marks:15,submitted:false},
    {...evals[0],judge_id:'unassigned',marks:30},
  ];
  const [round]=roundScores(rounds,eligible,assignments,scores);
  assert.equal(round.average,19);
  assert.equal(round.evaluated,1);
  assert.equal(round.complete,false);
});

test('overall score matches the sum of the displayed round scores',()=>{
  const bothRounds=[...rounds,{id:'r2',name:'Round 2'}];
  const bothEligible=[...eligible,{round_id:'r2',team_id:'t'}];
  const judges=bothRounds.flatMap(({id})=>['a','b','c'].map(judge_id=>({round_id:id,judge_id})));
  const marks=judges.map(assignment=>({...assignment,team_id:'t',submitted:true,marks:assignment.judge_id==='c'?18:16}));
  const [overall]=calculate(teams,bothRounds,bothEligible,judges,marks,[]);
  assert.deepEqual(overall.scores.map(round=>round.score),[16.67,16.67]);
  assert.equal(overall.score,33.34);
});

test('overall leaderboard puts round scores in configured order and total last',()=>{
  const columns=[
    {id:'r2',name:'Round 2',position:2,published:true},
    {id:'r1',name:'Round 1',position:1,published:true},
    {id:'r3',name:'Round 3',position:3,published:true},
  ];
  const scores=[
    {round_id:'r2',round:'Round 2',score:0,complete:true},
    {round_id:'r3',round:'Round 3',score:12,complete:false},
    {round_id:'r1',round:'Round 1',score:17,complete:true},
  ];
  const entries=[{rank:1,name:'Team A',score:17,scores}];
  assert.deepEqual(leaderboardTable(entries,columns),{
    headers:['Rank','Team','Round 1','Round 2','Round 3','Total'],
    rows:[[1,'Team A',17,0,null,17]],
  });

  const published=leaderboardSnapshot(entries,[...columns,{id:'draft',name:'Unpublished draft',position:4,published:false}],'overall');
  assert.equal(published[0].scores.some(score=>score.round_id==='draft'),false);
  assert.equal(published[0].scores.find(score=>score.round_id==='r3').score,null);
  const renamed=[{id:'r1',name:'New name',position:1},{id:'new',name:'Added later',position:4}];
  assert.deepEqual(
    leaderboardTable(published,publishedLeaderboardRounds(published,renamed)),
    leaderboardTable(entries,columns)
  );
  assert.deepEqual(leaderboardTable(entries,publishedLeaderboardRounds(entries,columns)),leaderboardTable(entries,columns));
});

test('leaderboardRoster lists all approved teams and applies admin score edits immediately',()=>{
  const allTeams=[
    {id:'t1',number:1,name:'Alpha',status:'approved'},
    {id:'t2',number:2,name:'Beta',status:'approved'},
    {id:'t3',number:3,name:'Gamma',status:'approved'},
    {id:'t4',number:4,name:'Pending Team',status:'pending'},
  ];
  const allRounds=[
    {id:'r2',name:'Round 2',position:2,published:true},
    {id:'r1',name:'Round 1',position:1,published:true},
  ];
  // Only t1 has a judge evaluation; t2 gets an admin score edit without judge evals or round_teams entry; t3 has no scores yet.
  const roster=leaderboardRoster(
    allTeams,
    allRounds,
    [{round_id:'r1',team_id:'t1'}],
    [{round_id:'r1',judge_id:'j1'}],
    [{round_id:'r1',team_id:'t1',judge_id:'j1',marks:15,submitted:true}],
    [{round_id:'r1',team_id:'t2',marks:20,reason:'Admin edit'},{round_id:'r2',team_id:'t2',marks:18,reason:'Admin edit'}],
  );
  assert.deepEqual(roster.map(entry=>({name:entry.name,rank:entry.rank,score:entry.score})),[
    {name:'Beta',rank:1,score:38},
    {name:'Alpha',rank:2,score:15},
    {name:'Gamma',rank:null,score:null},
  ]);
  assert.deepEqual(leaderboardTable(roster,allRounds),{
    headers:['Rank','Team','Round 1','Round 2','Total'],
    rows:[
      [1,'Beta',20,18,38],
      [2,'Alpha',15,null,15],
      [null,'Gamma',null,null,null],
    ],
  });
  const snap=leaderboardSnapshot(roster,allRounds,'overall');
  assert.deepEqual(leaderboardTable(snap,publishedLeaderboardRounds(snap,allRounds)),{
    headers:['Rank','Team','Round 1','Round 2','Total'],
    rows:[
      [1,'Beta',20,18,38],
      [2,'Alpha',15,null,15],
      [null,'Gamma',null,null,null],
    ],
  });
});
