import {authorize} from '@/lib/supabase';
import {recordActivity} from '@/lib/activity';
import {leaderboard} from '@/app/actions';
import {leaderboardTable} from '@/lib/ranking.mjs';
import {difficultyLabel} from '@/lib/feedback.mjs';
const cell=(value:unknown)=>{let s=String(value??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
export async function GET(req:Request,{params}:{params:Promise<{kind:string}>}){const {client,user}=await authorize('admin');const {kind}=await params;let rows:unknown[][]=[];if(kind==='registrations'){const {data,error}=await client.from('teams').select('number,name,status,kind,team_members(*)');if(error)throw error;rows=[['Team number','Team','Status','Type','Member','Email','College','Department','Year','Roll'],...(data||[]).flatMap(t=>t.team_members.map((m:Record<string,unknown>)=>[t.number,t.name,t.status,t.kind,m.name,m.email,m.college,m.department,m.year,m.roll]))];}else if(kind==='leaderboard'){
  const params=new URL(req.url).searchParams;
  const scope=params.get('scope')||'overall';
  const roundIds=(params.get('roundIds')||'').split(',').map(id=>id.trim()).filter(Boolean);
  const includeTotal=params.get('includeTotal')!=='false';
  const ranking=await leaderboard(client,scope,scope==='overall',roundIds.length?roundIds:undefined);
  const table=leaderboardTable(ranking.rows,ranking.rounds,scope,{includeTotal});
  rows=scope==='overall'?[table.headers,...table.rows]:[
    [...table.headers,'Provisional'],
    ...table.rows.map((row,index)=>[...row,ranking.rows[index].provisional]),
  ];
}else if(kind==='feedbacks'){
  const roundFilter=new URL(req.url).searchParams.get('round')||'';
  const [fbRes,teamsRes,roundsRes]=await Promise.all([
    client.from('round_feedbacks').select('*').order('created_at',{ascending:false}),
    client.from('teams').select('id,number,name'),
    client.from('rounds').select('id,name'),
  ]);
  if(fbRes.error)throw fbRes.error;
  const teamById=new Map((teamsRes.data||[]).map(t=>[t.id,t]));
  const roundById=new Map((roundsRes.data||[]).map(r=>[r.id,r]));
  const items=(fbRes.data||[]).filter(f=>!roundFilter||roundFilter==='all'||f.round_id===roundFilter);
  rows=[
    ['Team number','Team','Round','Problem Statement (1-5)','Difficulty','Judge (1-5)','Hackathon (1-5)','Platform (1-5)','Overall Avg','Comments','Submitted At'],
    ...items.map(f=>{
      const t=teamById.get(f.team_id);
      const r=roundById.get(f.round_id);
      const avg=Math.round(((Number(f.problem_rating)+Number(f.judge_rating)+Number(f.hackathon_rating)+Number(f.platform_rating))/4)*100)/100;
      return [
        t?'HACK-'+String(t.number).padStart(4,'0'):'',
        t?.name||'Team',
        r?.name||'Round',
        f.problem_rating,
        difficultyLabel(f.difficulty_level),
        f.judge_rating,
        f.hackathon_rating,
        f.platform_rating,
        avg,
        f.comments||'',
        f.created_at||'',
      ];
    }),
  ];
}else return new Response('Not found',{status:404});await recordActivity(user.id,'export_downloaded',{kind});return new Response(rows.map(r=>r.map(cell).join(',')).join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="${kind}.csv"`,'Cache-Control':'no-store'}});}
