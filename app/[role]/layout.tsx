import {authorize} from '@/lib/supabase';
import {publicSettings} from '@/lib/public-settings';
import type {PendingRoundFeedback} from '@/app/actions';
import WorkspaceShell from '@/components/workspace-shell';
import {redirect} from 'next/navigation';
export default async function RoleLayout({children,params}:{children:React.ReactNode;params:Promise<{role:string}>}){
  const {role}=await params;
  if(!['admin','judge','participant','attendance'].includes(role))return children;
  const [{client,profile,user},settings]=await Promise.all([authorize(role),publicSettings().catch(()=>null)]);
  if(role==='admin'&&profile.must_change_password)redirect('/reset-password');
  let pendingFeedbacks:PendingRoundFeedback[]=[];
  if(role==='participant'){
    const pendingRes=await client.rpc('pending_team_feedbacks');
    if(!pendingRes.error&&Array.isArray(pendingRes.data)){
      pendingFeedbacks=(pendingRes.data as {
        round_id:string;round_name:string;round_position:number|string;
        team_id:string;team_name:string;evaluated_at:string;
      }[]).map(row=>({
        roundId:row.round_id,
        roundName:String(row.round_name||'Round'),
        roundPosition:Number(row.round_position??0),
        teamId:row.team_id,
        teamName:String(row.team_name||'Team'),
        evaluatedAt:row.evaluated_at,
      }));
    }
  }
  return <WorkspaceShell role={role} userId={user.id} name={profile.name} event={settings?.name||'Hackportal'} pendingFeedbacks={pendingFeedbacks}>{children}</WorkspaceShell>;
}
