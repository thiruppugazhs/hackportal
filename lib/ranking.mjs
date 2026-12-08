export function rank(rows){return [...rows].sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)).map((row,i,all)=>({...row,rank:i&&row.score===all[i-1].score?all.findIndex(x=>x.score===row.score)+1:i+1}));}
const roundKey=({team_id,round_id})=>team_id+':'+round_id;
const toCents=value=>Math.round((Number(value)+Number.EPSILON)*100);

export function roundScores(rounds,eligible,assignments,evaluations,overrides=[],scope='overall'){
  const roundById=new Map(rounds.map(round=>[round.id,round]));
  const assignedByRound=new Map();
  for(const assignment of assignments){
    const judges=assignedByRound.get(assignment.round_id)??new Set();
    judges.add(assignment.judge_id);
    assignedByRound.set(assignment.round_id,judges);
  }

  const submittedByRoundTeam=new Map();
  for(const evaluation of evaluations){
    if(!evaluation.submitted||!assignedByRound.get(evaluation.round_id)?.has(evaluation.judge_id)) continue;
    const key=roundKey(evaluation);
    const marks=submittedByRoundTeam.get(key)??new Map();
    marks.set(evaluation.judge_id,Number(evaluation.marks));
    submittedByRoundTeam.set(key,marks);
  }
  const overrideByRoundTeam=new Map(overrides.map(override=>[roundKey(override),override]));
  const pairs=new Map();
  for(const entry of eligible) pairs.set(roundKey(entry),{team_id:entry.team_id,round_id:entry.round_id});
  for(const override of overrides){
    const key=roundKey(override);
    if(!pairs.has(key)) pairs.set(key,{team_id:override.team_id,round_id:override.round_id});
  }

  return [...pairs.values()].flatMap(entry=>{
    const round=roundById.get(entry.round_id);
    if(!round||(scope!=='overall'&&scope!==round.id)) return [];
    const key=roundKey(entry);
    const marks=[...(submittedByRoundTeam.get(key)?.values()??[])];
    const expected=assignedByRound.get(round.id)?.size??0;
    const average=marks.length?toCents(marks.reduce((sum,mark)=>sum+mark,0)/marks.length)/100:null;
    const override=overrideByRoundTeam.get(key);
    const hasOverride=override!==undefined;
    return [{
      team_id:entry.team_id,round_id:round.id,round:round.name,average,
      score:hasOverride?toCents(override.marks)/100:average,
      complete:hasOverride||(expected>0&&marks.length===expected),
      overridden:hasOverride,
      overrideReason:hasOverride?(override.reason??''):null,
      evaluated:marks.length,expected,
    }];
  });
}

export function calculate(teams,rounds,eligible,assignments,evaluations,overrides,scope='overall'){
  const scoresByTeam=new Map();
  for(const {team_id,...score} of roundScores(rounds,eligible,assignments,evaluations,overrides,scope)){
    const teamScores=scoresByTeam.get(team_id)??[];
    teamScores.push(score);
    scoresByTeam.set(team_id,teamScores);
  }

  const results=teams.filter(team=>team.status==='approved').flatMap(team=>{
    const scores=scoresByTeam.get(team.id)??[];
    const included=scores.filter(round=>round.score!==null&&(scope!=='overall'||round.complete));
    if(!included.length) return [];
    // Add each displayed round score at the same precision used in round rankings.
    const score=included.reduce((sum,round)=>sum+toCents(round.score),0)/100;
    return [{id:team.id,name:team.name,number:team.number,avatar:team.avatar??null,score,provisional:scores.some(round=>!round.complete),scores}];
  });
  return rank(results);
}

export function leaderboardRoster(teams,rounds,eligible,assignments,evaluations,overrides,scope='overall'){
  const scoresByTeam=new Map();
  for(const {team_id,...score} of roundScores(rounds,eligible,assignments,evaluations,overrides,scope)){
    const teamScores=scoresByTeam.get(team_id)??[];
    teamScores.push(score);
    scoresByTeam.set(team_id,teamScores);
  }
  const ranked=calculate(teams,rounds,eligible,assignments,evaluations,overrides,scope);
  const rankedIds=new Set(ranked.map(entry=>entry.id));
  const unranked=teams
    .filter(team=>team.status==='approved'&&!rankedIds.has(team.id))
    .sort((a,b)=>a.name.localeCompare(b.name)||Number(a.number)-Number(b.number))
    .map(team=>({
      id:team.id,name:team.name,number:team.number,avatar:team.avatar??null,rank:null,score:null,
      provisional:true,scores:scoresByTeam.get(team.id)??[],
    }));
  return [...ranked,...unranked];
}

export const orderRounds=rounds=>[...rounds].sort((a,b)=>
  (a.position??Number.MAX_SAFE_INTEGER)-(b.position??Number.MAX_SAFE_INTEGER)||
  a.name.localeCompare(b.name,undefined,{numeric:true})
);

export function leaderboardTable(entries,rounds,scope='overall'){
  const columns=scope==='overall'?orderRounds(rounds):[];
  return {
    headers:['Rank','Team',...columns.map(round=>round.name),scope==='overall'?'Total':'Round score'],
    rows:entries.map(entry=>{
      const finalized=new Map((entry.scores??[]).filter(score=>score.complete).map(score=>[score.round_id,score.score]));
      return [entry.rank??null,entry.name,...columns.map(round=>finalized.get(round.id)??null),entry.score??null];
    }),
  };
}

export function leaderboardSnapshot(entries,rounds,scope){
  if(scope!=='overall') return entries;
  const countedRounds=new Set(entries.flatMap(entry=>(entry.scores??[])
    .filter(score=>score.complete&&score.score!==null).map(score=>score.round_id)));
  const columns=orderRounds(rounds.filter(round=>round.published||countedRounds.has(round.id)));
  return entries.map(entry=>{
    const finalized=new Map((entry.scores??[]).filter(score=>score.complete).map(score=>[score.round_id,score.score]));
    return {
      ...entry,
      scores:columns.map((round,index)=>({
        round_id:round.id,round:round.name,position:index,
        complete:finalized.has(round.id),score:finalized.get(round.id)??null,
      })),
    };
  });
}

export function publishedLeaderboardRounds(entries,knownRounds){
  const stored=new Map();
  for(const entry of entries){
    for(const score of entry.scores??[]){
      if(!stored.has(score.round_id)) stored.set(score.round_id,{id:score.round_id,name:score.round,position:score.position});
    }
  }
  if([...stored.values()].some(round=>round.position!==undefined)) return [...stored.values()];

  // Older snapshots contain scored rounds, while the workspace can supply the other visible rounds.
  for(const round of knownRounds){
    stored.set(round.id,{...round,name:stored.get(round.id)?.name??round.name});
  }
  return [...stored.values()];
}
