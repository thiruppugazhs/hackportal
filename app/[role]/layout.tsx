import {authorize} from '@/lib/supabase';
import {publicSettings} from '@/lib/public-settings';
import WorkspaceShell from '@/components/workspace-shell';
import {redirect} from 'next/navigation';
export default async function RoleLayout({children,params}:{children:React.ReactNode;params:Promise<{role:string}>}){const {role}=await params;if(!['admin','judge','participant','attendance'].includes(role))return children;const [{profile,user},settings]=await Promise.all([authorize(role),publicSettings().catch(()=>null)]);if(role==='admin'&&profile.must_change_password)redirect('/reset-password');return <WorkspaceShell role={role} userId={user.id} name={profile.name} event={settings?.name||'Hackportal'}>{children}</WorkspaceShell>}
