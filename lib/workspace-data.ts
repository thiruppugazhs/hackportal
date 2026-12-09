import type {db} from '@/lib/supabase';
import {tables,workspaceTables,needsProblemCounts} from '@/lib/workspace-queries.mjs';
// Supabase schema is not generated yet; keep the same heterogeneous row shape as the table reads.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type WorkspaceData={results:any[][];counts:{problem_id:string;selected:number}[]};
export async function loadWorkspaceData(client:Awaited<ReturnType<typeof db>>,role:string,section:string):Promise<WorkspaceData>{
 const wanted=workspaceTables(role,section),includeCounts=needsProblemCounts(role,section);
 const snapshot=await client.rpc('workspace_snapshot',{requested:wanted,include_problem_counts:includeCounts});
 if(!snapshot.error&&snapshot.data?.tables){return {results:tables.map(t=>snapshot.data.tables[t]||[]),counts:snapshot.data.problem_counts||[]};}
 // Older deployments remain usable until the new migration is applied.
 const fallbackable=!snapshot.error||['PGRST202','42883'].includes(snapshot.error.code)||/Invalid module table/i.test(snapshot.error.message||'');
 if(snapshot.error&&!fallbackable)throw new Error('Unable to load workspace data: '+snapshot.error.message);
 const selected=new Set(wanted);
 const [results,count]=await Promise.all([Promise.all(tables.map(async t=>{if(!selected.has(t))return [];const r=await client.from(t).select('*');if(r.error){if((t==='team_attendance'||t==='round_feedbacks'||t==='support_tickets'||t==='support_messages')&&['42P01','PGRST205'].includes(r.error.code||''))return [];throw new Error('Unable to load '+t+': '+r.error.message);}return r.data||[];})),includeCounts?client.rpc('problem_counts'):Promise.resolve({data:[]})]);
 return {results,counts:count.data||[]};
}
