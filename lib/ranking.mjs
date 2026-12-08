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
    const assignedCount=assignedByRound.get(round.id)?.size??0;
    const rawLimit=round.judge_limit===null||round.judge_limit===undefined||round.judge_limit===''?null:Number(round.judge_limit);
    const judgeLimit=rawLimit!==null&&Number.isInteger(rawLimit)&&rawLimit>0?rawLimit:null;
    const expected=judgeLimit!==null?Math.min(assignedCount,judgeLimit):assignedCount;
    const average=marks.length?toCents(marks.reduce((sum,mark)=>sum+mark,0)/marks.length)/100:null;
    const override=overrideByRoundTeam.get(key);
    const hasOverride=override!==undefined;
    return [{
      team_id:entry.team_id,round_id:round.id,round:round.name,average,
      score:hasOverride?toCents(override.marks)/100:average,
      complete:hasOverride||(expected>0&&marks.length>=expected),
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

export function leaderboardTable(entries,rounds,scope='overall',options={}){
  const includeTotal=options.includeTotal!==false;
  const columns=scope==='overall'?orderRounds(rounds):[];
  return {
    headers:['Rank','Team',...columns.map(round=>round.name),...(includeTotal?[scope==='overall'?'Total':'Round score']:[])],
    rows:entries.map(entry=>{
      const finalized=new Map((entry.scores??[]).filter(score=>score.complete).map(score=>[score.round_id,score.score]));
      return [
        entry.rank??null,
        entry.name,
        ...columns.map(round=>finalized.get(round.id)??null),
        ...(includeTotal?[entry.score??null]:[]),
      ];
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

export function leaderboardPublishPresets(rounds){
  const ordered=orderRounds(rounds);
  if(!ordered.length) return [];
  const presets=[];
  presets.push({key:'r1',label:`Only ${ordered[0].name}`,mode:'custom',roundIds:[ordered[0].id]});
  if(ordered.length>=2){
    presets.push({key:'r2',label:`Only ${ordered[1].name}`,mode:'custom',roundIds:[ordered[1].id]});
    presets.push({key:'r1_r2',label:`${ordered[0].name} and ${ordered[1].name}`,mode:'custom',roundIds:[ordered[0].id,ordered[1].id]});
  }
  for(let i=2;i<ordered.length;i++){
    presets.push({key:`r${i+1}`,label:`${ordered[i].name} Alone`,mode:'custom',roundIds:[ordered[i].id]});
  }
  presets.push({key:'all',label:'All',mode:'all',roundIds:ordered.map(round=>round.id)});
  return presets;
}

function normalizeRevealedPlaces(places){
  if(!Array.isArray(places)) return [1,2,3];
  const valid=new Set();
  for(const place of places){
    const n=Number(place);
    if(n===1||n===2||n===3) valid.add(n);
  }
  return [1,2,3].filter(n=>valid.has(n));
}

export function normalizeVisibility(vis){
  if(vis&&typeof vis==='object'&&vis.mode==='teams'){
    const ids=[...new Set((Array.isArray(vis.teamIds)?vis.teamIds:[]).filter(id=>typeof id==='string'&&id.trim()))];
    if(ids.length) return {mode:'teams',teamIds:ids};
  }
  return {mode:'all',teamIds:[]};
}

export function canTeamViewLeaderboardPart(visibility,viewerTeamId){
  if(!visibility||visibility.mode!=='teams') return true;
  if(!viewerTeamId) return false;
  return Array.isArray(visibility.teamIds)&&visibility.teamIds.includes(viewerTeamId);
}

export function buildPublishedLeaderboard(teams,rounds,eligible,assignments,evaluations,overrides,options={}){
  const ordered=orderRounds(rounds);
  const requestedIds=Array.isArray(options.roundIds)?options.roundIds.filter(id=>typeof id==='string'):[];
  const requestedSet=new Set(requestedIds);
  const isCustom=options.mode==='custom'&&requestedSet.size>0;
  const matchedRounds=isCustom?ordered.filter(round=>requestedSet.has(round.id)):ordered;
  const resolvedMode=isCustom&&matchedRounds.length>0?'custom':'all';
  const selectedRounds=resolvedMode==='custom'?matchedRounds:ordered;
  const includeTotal=options.includeTotal!==false;
  const publishScoreboard=options.publishScoreboard!==false;
  const rawRevealed=normalizeRevealedPlaces(options.revealedPlaces);
  const podiumEnabled=options.podiumEnabled===undefined?rawRevealed.length>0:Boolean(options.podiumEnabled);
  const revealedPlaces=podiumEnabled?rawRevealed:[];
  const revealedSet=new Set(revealedPlaces);
  const podiumVisibility=normalizeVisibility(options.podiumVisibility);
  const scoreboardVisibility=normalizeVisibility(options.scoreboardVisibility);
  const roster=leaderboardRoster(teams,selectedRounds,eligible,assignments,evaluations,overrides,'overall');
  const fullEntries=roster.map(entry=>{
    const finalized=new Map((entry.scores??[]).filter(score=>score.complete).map(score=>[score.round_id,score.score]));
    return {
      ...entry,
      scores:selectedRounds.map((round,index)=>({
        round_id:round.id,round:round.name,position:index,
        complete:finalized.has(round.id),score:finalized.get(round.id)??null,
      })),
    };
  });
  const topThree=fullEntries.filter(entry=>entry.rank!==null&&entry.score!==null).slice(0,3);
  const podiumEntries=podiumEnabled
    ?topThree
      .map((entry,index)=>({
        slot:index+1,
        id:entry.id,
        name:entry.name,
        number:entry.number,
        avatar:entry.avatar??null,
        rank:entry.rank,
        score:entry.score,
      }))
      .filter(entry=>revealedSet.has(entry.slot))
    :[];
  const defaultLabel=resolvedMode==='all'
    ?'All rounds'
    :selectedRounds.map(round=>round.name).join(' and ');
  const label=typeof options.label==='string'&&options.label.trim()?options.label.trim():defaultLabel;
  return {
    version:2,
    mode:resolvedMode,
    roundIds:selectedRounds.map(round=>round.id),
    includeTotal,
    publishScoreboard,
    podiumEnabled,
    revealedPlaces,
    podiumVisibility,
    scoreboardVisibility,
    label,
    podiumEntries,
    entries:publishScoreboard?fullEntries:[],
  };
}

export function parsePublishedLeaderboard(raw){
  if(Array.isArray(raw)){
    const topThree=raw.filter(entry=>entry&&entry.rank!==null&&entry.score!==null).slice(0,3);
    return {
      mode:'all',
      roundIds:[],
      includeTotal:true,
      publishScoreboard:true,
      podiumEnabled:true,
      revealedPlaces:[1,2,3],
      podiumVisibility:{mode:'all',teamIds:[]},
      scoreboardVisibility:{mode:'all',teamIds:[]},
      label:null,
      podiumEntries:topThree.map((entry,index)=>({
        slot:index+1,
        id:entry.id,
        name:entry.name,
        number:entry.number,
        avatar:entry.avatar??null,
        rank:entry.rank,
        score:entry.score,
      })),
      entries:raw,
    };
  }
  if(raw&&typeof raw==='object'&&Array.isArray(raw.entries)){
    const publishScoreboard=raw.publishScoreboard!==false;
    const rawRevealed=normalizeRevealedPlaces(raw.revealedPlaces);
    const podiumEnabled=raw.podiumEnabled===undefined?rawRevealed.length>0:Boolean(raw.podiumEnabled);
    const revealedPlaces=podiumEnabled?rawRevealed:[];
    const revealedSet=new Set(revealedPlaces);
    const podiumVisibility=normalizeVisibility(raw.podiumVisibility);
    const scoreboardVisibility=normalizeVisibility(raw.scoreboardVisibility);
    const podiumEntries=podiumEnabled
      ?(Array.isArray(raw.podiumEntries)
        ?raw.podiumEntries.filter(entry=>entry&&(entry.slot===1||entry.slot===2||entry.slot===3)&&revealedSet.has(entry.slot))
        :raw.entries
          .filter(entry=>entry&&entry.rank!==null&&entry.score!==null)
          .slice(0,3)
          .map((entry,index)=>({
            slot:index+1,
            id:entry.id,
            name:entry.name,
            number:entry.number,
            avatar:entry.avatar??null,
            rank:entry.rank,
            score:entry.score,
          }))
          .filter(entry=>revealedSet.has(entry.slot)))
      :[];
    return {
      mode:raw.mode==='custom'?'custom':'all',
      roundIds:Array.isArray(raw.roundIds)?raw.roundIds.filter(id=>typeof id==='string'):[],
      includeTotal:raw.includeTotal!==false,
      publishScoreboard,
      podiumEnabled,
      revealedPlaces,
      podiumVisibility,
      scoreboardVisibility,
      label:typeof raw.label==='string'&&raw.label.trim()?raw.label.trim():null,
      podiumEntries,
      entries:raw.entries,
    };
  }
  return {
    mode:'all',
    roundIds:[],
    includeTotal:true,
    publishScoreboard:false,
    podiumEnabled:false,
    revealedPlaces:[],
    podiumVisibility:{mode:'all',teamIds:[]},
    scoreboardVisibility:{mode:'all',teamIds:[]},
    label:null,
    podiumEntries:[],
    entries:[],
  };
}

export function publishedLeaderboardRounds(entries,knownRounds,selectedRoundIds=[]){
  const stored=new Map();
  for(const entry of entries){
    for(const score of entry.scores??[]){
      if(!stored.has(score.round_id)) stored.set(score.round_id,{id:score.round_id,name:score.round,position:score.position});
    }
  }
  if([...stored.values()].some(round=>round.position!==undefined)) return [...stored.values()];
  if(Array.isArray(selectedRoundIds)&&selectedRoundIds.length){
    const allowed=new Set(selectedRoundIds);
    const matched=orderRounds(knownRounds).filter(round=>allowed.has(round.id));
    if(matched.length) return matched;
  }

  // Older snapshots contain scored rounds, while the workspace can supply the other visible rounds.
  for(const round of knownRounds){
    stored.set(round.id,{...round,name:stored.get(round.id)?.name??round.name});
  }
  return [...stored.values()];
}
