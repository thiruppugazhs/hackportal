import {authorize,db} from '@/lib/supabase';
import {publicSettings} from '@/lib/public-settings';
import type {PendingRoundFeedback} from '@/app/actions';
import type {RegistrationGroupInvite} from '@/lib/group-invite';
import WorkspaceShell from '@/components/workspace-shell';
import {redirect} from 'next/navigation';
export default async function RoleLayout({children,params}:{children:React.ReactNode;params:Promise<{role:string}>}){
  const {role}=await params;
  if(!['admin','judge','participant','attendance'].includes(role))return children;
  const [{profile,user},settings,pendingRes,inviteRes]=await Promise.all([
    authorize(role),
    publicSettings().catch(()=>null),
    role==='participant'
      ?db().then(c=>c.rpc('pending_team_feedbacks')).catch(()=>({data:null,error:true}))
      :Promise.resolve({data:null,error:null}),
    role==='participant'
      ?db().then(c=>c.rpc('get_registration_group_invite').maybeSingle<RegistrationGroupInvite>()).catch(()=>({data:null}))
      :Promise.resolve({data:null}),
  ]);
  if(role==='admin'&&profile.must_change_password)redirect('/reset-password');
  let pendingFeedbacks:PendingRoundFeedback[]=[];
  if(role==='participant'&&!pendingRes.error&&Array.isArray(pendingRes.data)){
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
  const groupInvite=inviteRes.data;
  return <WorkspaceShell role={role} userId={user.id} name={profile.name} avatarUrl={(profile.avatar_url as string|null|undefined)??null} accountCreatedAt={(profile.created_at as string|null|undefined)??null} showWelcome={!profile.welcome_seen_at} event={settings?.name||'Hackportal'} pendingFeedbacks={pendingFeedbacks} groupInvite={groupInvite}>{groupInvite?null:children}</WorkspaceShell>;
}
