import {authorize} from '@/lib/supabase';
import {recordActivity} from '@/lib/activity';
import {leaderboard} from '@/app/actions';
import {leaderboardTable} from '@/lib/ranking.mjs';
const cell=(value:unknown)=>{let s=String(value??'');if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
export async function GET(req:Request,{params}:{params:Promise<{kind:string}>}){const {client,user}=await authorize('admin');const {kind}=await params;let rows:unknown[][]=[];if(kind==='registrations'){const {data,error}=await client.from('teams').select('number,name,status,kind,team_members(*)');if(error)throw error;rows=[['Team number','Team','Status','Type','Member','Email','College','Department','Year','Roll'],...(data||[]).flatMap(t=>t.team_members.map((m:Record<string,unknown>)=>[t.number,t.name,t.status,t.kind,m.name,m.email,m.college,m.department,m.year,m.roll]))];}else if(kind==='leaderboard'){
  const scope=new URL(req.url).searchParams.get('scope')||'overall';
  const ranking=await leaderboard(client,scope,scope==='overall');
  const table=leaderboardTable(ranking.rows,ranking.rounds,scope);
  rows=scope==='overall'?[table.headers,...table.rows]:[
    [...table.headers,'Provisional'],
    ...table.rows.map((row,index)=>[...row,ranking.rows[index].provisional]),
  ];
}else return new Response('Not found',{status:404});await recordActivity(user.id,'export_downloaded',{kind});return new Response(rows.map(r=>r.map(cell).join(',')).join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="${kind}.csv"`,'Cache-Control':'no-store'}});}
