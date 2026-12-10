import Link from 'next/link';
import {adminClient,type db} from '@/lib/supabase';
import {emailConfigured} from '@/lib/transactional-email';
import RecordsTable from './records-table';
import HealthRefresh from './health-refresh';
import ParticipantAccountAction from './participant-account-action';
import {Metrics} from './ui';

type Client=Awaited<ReturnType<typeof db>>;
type ActivityRow={
  id:string;
  actor_name:string|null;
  action:string;
  created_at:string;
  details:Record<string,unknown>|null;
  actor_ip?:string|null;
};
const categories=[
  {id:'admin',label:'Admin'},
  {id:'judge',label:'Judges'},
  {id:'attendance',label:'Attendance Markers'},
  {id:'participant',label:'Participants'},
] as const;
const actionLabels:Record<string,string>={
  problem:'Problem statement saved',
  problem_publish_all:'Problem statements published',
  problem_unpublish_all:'Problem statements unpublished',
  problem_publication:'Problem statement publication changed',
  problem_selection_gate:'Problem selection changed',
  round:'Round saved',
  registration:'Registration decision saved',
  assignment:'Judge assigned to round',
  eligibility:'Round eligibility added',
  remove_assignment:'Judge assignment removed',
  remove_eligibility:'Round eligibility removed',
  judge:'Judge account created',
  attendance_marker:'Attendance marker created',
  attendance_checked_in:'Team attendance checked in',
  attendance_removed:'Team attendance removed',
  attendance_marker_deleted:'Attendance marker deleted',
  attendance_marker_switch:'Attendance marker status updated',
  team_avatar_updated:'Team avatar updated',
  announcement:'Announcement saved',
  publish:'Leaderboard published',
  unpublish:'Leaderboard unpublished',
  override:'Score adjusted',
  settings:'Event settings saved',
  registration_requested:'Registration submitted',
  participant_account_ban:'Participant account banned',
  participant_account_unban:'Participant account unbanned',
  participant_account_delete:'Participant account deleted',
  submission_finalized:'Final submission saved',
  evaluation_submitted:'Evaluation submitted or updated',
};
const dateTime=new Intl.DateTimeFormat('en-IN',{
  dateStyle:'medium',timeStyle:'medium',timeZone:'Asia/Kolkata',
});
const pageSize=40;

export async function ParticipantAccounts({client,query}:{client:Client;query:Record<string,string>}){
  const index=Number(query.page);
  const page=Number.isSafeInteger(index)&&index>0&&index<=1_000_000?index:1;
  const offset=(page-1)*pageSize;
  const href=(number:number)=>number===1?'/admin/users':'/admin/users?page='+number;
  const {data,count,error}=await client.from('profiles')
    .select('id,name,email,created_at,active,account_deleted_at,account_removal_pending',{count:'exact'})
    .eq('role','participant').eq('email_verified',true)
    .order('created_at',{ascending:false}).order('id',{ascending:false})
    .range(offset,offset+pageSize-1);
  if(error) return <p className="error" role="alert">Participant accounts are unavailable. Check the database connection and apply migration 019 if it is pending.</p>;
  const total=count??0;

  return <>
    <Metrics items={[["Email-verified accounts created",total]]}/>
    <RecordsTable label="Participant accounts" columns={['Name','Email','Account created (IST)','Account status','Actions']}
      emptyMessage={total?'No accounts on this page.':'No email-verified participant accounts yet.'}
      records={(data??[]).map(account=>{
        const deleted=Boolean(account.account_deleted_at);
        const status=account.account_removal_pending?'Removal pending':deleted?'Deleted':account.active?'Active':'Banned';
        return {id:account.id,cells:[
          account.name,
          deleted?'—':account.email,
          account.created_at?<time key="created" dateTime={account.created_at}>{dateTime.format(new Date(account.created_at))}</time>:'—',
          <span key="status" className={'health-status '+(status==='Active'?'health-ok':'health-attention')}>{status}</span>,
          <div key="actions" className="record-row-actions">
            {!deleted&&!account.account_removal_pending&&<ParticipantAccountAction operation={account.active?'ban':'unban'} participantId={account.id}/>}
            <ParticipantAccountAction operation="delete" participantId={account.id}/>
          </div>,
        ]};
      })}/>
    {(page>1||offset+pageSize<total)&&<nav className="record-row-actions" aria-label="Account pages">
      {page>1&&<Link className="btn secondary" href={href(page-1)}>Previous</Link>}
      <span className="muted">Page {page}</span>
      {offset+pageSize<total&&<Link className="btn secondary" href={href(page+1)}>Next</Link>}
    </nav>}
  </>;
}

export async function ActivityLogs({client,query}:{client:Client;query:Record<string,string>}){
  const category=categories.find(item=>item.id===query.category)??categories[0];
  const pageCandidate=Number(query.page);
  const page=Number.isSafeInteger(pageCandidate)&&pageCandidate>0&&pageCandidate<=10_000?pageCandidate:1;
  const href=(id:string,index=1)=>'/admin/logs?'+new URLSearchParams({category:id,...(index>1?{page:String(index)}:{})});
  const offset=(page-1)*pageSize;
  const readPage=(columns:string)=>client.from('audit_logs').select(columns)
    .eq('actor_role',category.id).order('created_at',{ascending:false})
    .order('id',{ascending:false}).range(offset,offset+pageSize)
    .overrideTypes<ActivityRow[],{merge:false}>();
  const columns='id,actor_name,action,details,created_at';
  const result=await readPage(columns+',actor_ip');
  const {data,error}=['42703','PGRST204'].includes(result.error?.code??'')?await readPage(columns):result;
  const rows=data?.slice(0,pageSize)??[];

  return <>
    <nav className="round-tabs records-round-tabs" aria-label="Log categories">
      {categories.map(item=><Link key={item.id} href={href(item.id)}
        aria-current={item.id===category.id?'page':undefined}>{item.label}</Link>)}
    </nav>
    {error?<p className="error" role="alert">Activity logs are unavailable. Check the database connection and apply migration 009 if it is pending.</p>
      :<RecordsTable label={category.label+' activity'} columns={['Time (IST)','User','Action','Target','IP address']}
        emptyMessage="No activity has been recorded for this role yet."
        records={rows.map(row=>{
          const status=typeof row.details?.status==='string'?row.details.status:'';
          const record=typeof row.details?.id==='string'&&row.details.id?row.details.id:row.details?.kind;
          const target=typeof row.details?.target==='string'&&row.details.target?row.details.target:record;
          const action=actionLabels[row.action]??String(row.action).replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
          return {id:row.id,cells:[
            <time key="time" dateTime={row.created_at}>{dateTime.format(new Date(row.created_at))}</time>,
            row.actor_name||'Unknown user',
            action+(status?' · '+status:''),
            typeof target==='string'?<span key="target" title={typeof record==='string'?record:undefined}>{target}</span>:'—',
            row.actor_ip||'Unavailable',
          ]};
        })}/>}
    {!error&&(page>1||(data?.length??0)>pageSize)&&<nav className="record-row-actions" aria-label="Log pages">
      {page>1&&<Link className="btn secondary" href={href(category.id,page-1)}>Previous</Link>}
      <span className="muted">Page {page}</span>
      {(data?.length??0)>pageSize&&page<10_000&&<Link className="btn secondary" href={href(category.id,page+1)}>Next</Link>}
    </nav>}
  </>;
}

async function checkService(name:string,description:string,check:()=>Promise<boolean>){
  const start=performance.now();
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    const result=await Promise.race([
      check(),
      new Promise<boolean>(resolve=>{timer=setTimeout(()=>resolve(false),5000);}),
    ]);
    return {name,description,status:result?'Operational':'Needs attention',duration:Math.round(performance.now()-start)};
  }catch{
    return {name,description,status:'Needs attention',duration:Math.round(performance.now()-start)};
  }finally{
    clearTimeout(timer);
  }
}

export async function SystemHealth({client}:{client:Client}){
  const checks=await Promise.all([
    checkService('Database','Reads the event configuration.',async()=>{
      const {data,error}=await client.from('event_settings').select('id').eq('id',true).maybeSingle();
      return !error&&Boolean(data);
    }),
    checkService('Authentication','Validates the current admin session with Supabase Auth.',async()=>{
      const {data,error}=await client.auth.getUser();
      return !error&&Boolean(data.user);
    }),
    checkService('Submission storage','Checks that the submissions bucket exists and is private.',async()=>{
      const {data,error}=await adminClient().storage.getBucket('submissions');
      return !error&&data?.public===false;
    }),
    checkService('Activity logs','Checks that the admin can read the activity log schema.',async()=>{
      const {error}=await client.from('audit_logs').select('id,actor_role,actor_ip').limit(1);
      return !error;
    }),
    emailConfigured()?
      checkService('Email service','Checks Brevo API access. Inbox delivery is separate.',async()=>{
        const response=await fetch('https://api.brevo.com/v3/account',{
          headers:{'api-key':process.env.BREVO_API_KEY!,accept:'application/json'},
          cache:'no-store',signal:AbortSignal.timeout(5000),
        });
        await response.body?.cancel();
        return response.ok;
      }):
      Promise.resolve({name:'Email service',description:'Set the Brevo API key and sender address to enable email.',status:'Not configured',duration:null}),
  ]);
  const checkedAt=new Date();

  return <RecordsTable label="Service health" columns={['Service','Status','Response time','Check']}
    actions={<><span className="muted">Last checked <time dateTime={checkedAt.toISOString()}>{dateTime.format(checkedAt)} IST</time></span><HealthRefresh/></>}
    records={checks.map(check=>({id:check.name,cells:[
      check.name,
      <span key="status" className={'health-status '+(check.status==='Operational'?'health-ok':'health-attention')}>{check.status}</span>,
      check.duration===null?'—':check.duration+' ms',
      check.description,
    ]}))}/>;
}
