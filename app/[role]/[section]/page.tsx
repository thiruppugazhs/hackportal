import {notFound,redirect} from 'next/navigation';
import Link from 'next/link';
import {loadRegistrationPaymentStatuses,registrationFeePaise} from '@/lib/registration-payment';
import {defaultReportDates,loadOverallReport,parseReportRange} from '@/lib/overall-report';
import {loadEventLibraryFolders} from '@/lib/event-library';
import {adminClient,authorize} from '@/lib/supabase';
import {saveAdmin} from '@/app/actions';
import {isJudgeLimitReached} from '@/lib/evaluation-validation.mjs';
import {Field,Select,AdminForm,Table,Metrics,EmptyState,FormSection} from '@/components/ui';
import {navigation} from '@/lib/navigation';
import Registration from '@/components/registration';
import Submission from '@/components/submission';
import {SelectionForm} from '@/components/otp-forms';
import {leaderboardRoster,orderRounds,roundScores,parsePublishedLeaderboard} from '@/lib/ranking.mjs';
import {loadWorkspaceData} from '@/lib/workspace-data';
import {registrationAvailability} from '@/lib/registration-validation.mjs';
import PendingButton from '@/components/pending-button';
import JudgeEvaluation from '@/components/judge-evaluation';
import RecordDialog from '@/components/record-dialog';
import RecordsTable from '@/components/records-table';
import InstantToggle from '@/components/instant-toggle';
import GroupInviteSettings from '@/components/group-invite-settings';
import type {RegistrationGroupInvite} from '@/lib/group-invite';
import DeleteRecord from '@/components/delete-record';
import AdminLeaderboard from '@/components/admin-leaderboard';
import AdminFeedbackAnalytics from '@/components/admin-feedback-analytics';
import AdminReports from '@/components/admin-reports';
import AdminEventLibrary from '@/components/admin-event-library';
import {AdminSupportInbox,ParticipantSupportCenter,type SupportTicketItem} from '@/components/support-center';
import ParticipantLeaderboardLive,{type PublishedBoardRow} from '@/components/participant-leaderboard-live';
import type {DifficultyLevel} from '@/lib/feedback.mjs';
import type {SupportStatus} from '@/lib/support.mjs';
import ProfileCard from '@/components/profile-card';
import AttendanceScanner from '@/components/attendance-scanner';
import UndoAttendance from '@/components/undo-attendance';
import TeamAvatar from '@/components/team-avatar';
import {TeamAvatarEditor} from '@/components/team-avatar-picker';
import {ActivityLogs,ParticipantAccounts,SystemHealth} from '@/components/admin-operations';
// Supabase dynamic table queries return heterogeneous rows until generated DB types are available.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row=Record<string,any>;
const code=(t:Row)=>'HACK-'+String(t.number).padStart(4,'0');
const dt=(s:string)=>s?new Date(new Date(s).getTime()+19800000).toISOString().slice(0,16):'';
const shown=(s:string,tz='Asia/Kolkata')=>s?new Date(s).toLocaleString('en-IN',{timeZone:tz}):'Not scheduled';
const statusText=(s:string)=><span className="status-text">{s.replaceAll('_',' ')}</span>;
const empty=(s:string)=><div className="card"><EmptyState>{s}</EmptyState></div>;
const opts=(rows:Row[],key='name')=>rows.map(r=>[r.id,String(r[key])] as [string,string]);
export const dynamic='force-dynamic';
export default async function Workspace({params,searchParams}:{params:Promise<{role:string;section:string}>,searchParams:Promise<Record<string,string>>}){const {role,section}=await params;const q=await searchParams;if(!navigation[role]?.some(x=>x[0]===section))notFound();const {client,profile,user}=await authorize(role);if(role==='admin'&&profile.must_change_password)redirect('/reset-password');if(role==='admin'&&section==='logs')return <ActivityLogs client={client} query={q}/>;
if(role==='admin'&&section==='users')return <ParticipantAccounts client={client} query={q}/>;
if(role==='admin'&&section==='reports'){
  const dates=defaultReportDates();
  const initialRange=parseReportRange(dates.start,dates.end)!;
  const initialReport=await loadOverallReport(client,initialRange).catch(()=>null);
  return <AdminReports initialStart={dates.start} initialEnd={dates.end} initialReport={initialReport}/>;
}
if(role==='admin'&&section==='event-library'){
  const {folders,migrationMissing}=await loadEventLibraryFolders();
  return <AdminEventLibrary folders={folders} migrationMissing={migrationMissing} createdId={typeof q.created==='string'?q.created:undefined}/>;
}
if(section==='profile'){
  if(role==='participant'){
    const [teamRes,membersRes,selectionsRes,problemsRes,submissionsRes]=await Promise.all([
      client.from('teams').select('*').eq('owner',user.id).maybeSingle(),
      client.from('team_members').select('team_id,email,college,department'),
      client.from('problem_selections').select('team_id,problem_id'),
      client.from('problem_statements').select('id,title'),
      client.from('submissions').select('id,team_id'),
    ]);
    const myTeam=teamRes.data;
    const myMembers=(membersRes.data||[]).filter(m=>myTeam&&m.team_id===myTeam.id);
    const selfMember=myMembers.find(m=>String(m.email).toLowerCase()===String(profile.email).toLowerCase())??myMembers[0];
    const selectedProblemId=(selectionsRes.data||[]).find(sel=>myTeam&&sel.team_id===myTeam.id)?.problem_id;
    const problemTitle=(problemsRes.data||[]).find(p=>p.id===selectedProblemId)?.title??null;
    const submissionCount=(submissionsRes.data||[]).filter(sub=>myTeam&&sub.team_id===myTeam.id).length;
    return <ProfileCard profile={profile} participant={{
      teamName:myTeam?.name??null,
      teamCode:myTeam?code(myTeam):null,
      teamAvatar:myTeam?.avatar??null,
      teamKind:myTeam?.kind??null,
      teamStatus:myTeam?.status??null,
      memberCount:myMembers.length,
      college:selfMember?.college??null,
      department:selfMember?.department??null,
      problemTitle,
      submissionCount,
    }}/>;
  }
  if(role==='judge'){
    const [roundsRes,eligibleRes,evaluationsRes]=await Promise.all([
      client.from('rounds').select('id,name,position').order('position'),
      client.from('round_teams').select('round_id,team_id'),
      client.from('evaluations').select('round_id,team_id,submitted'),
    ]);
    const assignedRounds=(roundsRes.data||[]).map(r=>String(r.name));
    const eligibleRows=eligibleRes.data||[];
    const assignedTeamsCount=new Set(eligibleRows.map(e=>e.team_id)).size;
    const completedEvaluations=(evaluationsRes.data||[]).filter(e=>e.submitted).length;
    const pendingEvaluations=Math.max(0,eligibleRows.length-completedEvaluations);
    return <ProfileCard profile={profile} judge={{
      assignedRounds,
      assignedTeamsCount,
      completedEvaluations,
      pendingEvaluations,
    }}/>;
  }
  return <ProfileCard profile={profile}/>;
}
if(role==='admin'&&section==='system-health')return <SystemHealth client={client}/>;
const needsParticipantAttendance=role==='participant'&&['dashboard','team','problem-statements','rounds','submissions'].includes(section);
const needsParticipantTeamId=role==='participant'&&section==='leaderboard';
const needsJudgeEvalCounts=role==='judge'&&['dashboard','submissions','evaluations'].includes(section);
const [{results,counts},attLookup,participantTeamLookup,judgeEvalCountsLookup,registrationPayments]=await Promise.all([
  loadWorkspaceData(client,role,section),
  needsParticipantAttendance
    ?client.from('team_attendance').select('team_id,checked_in_at').limit(1)
    :Promise.resolve({data:null,error:null}),
  needsParticipantTeamId
    ?client.from('teams').select('id').eq('owner',user.id).maybeSingle()
    :Promise.resolve({data:null,error:null}),
  needsJudgeEvalCounts
    ?client.rpc('round_evaluation_counts')
    :Promise.resolve({data:null,error:null}),
  role==='admin'&&section==='registrations'?loadRegistrationPaymentStatuses():Promise.resolve(null),
]);
const [settings,teams,members,problems,selections,rounds,eligible,assignments,submissions,files,evaluations,overrides,pubs,announcements,profiles,attendanceRecords,roundFeedbacks,supportTickets,supportMessages]=results;const s=settings[0];if(!s)return <section className="card stack"><h2>Event setup incomplete</h2><p>The database has no event settings row. Ask the administrator to apply the initial database migration.</p></section>;const team=teams.find(t=>t.owner===user.id);const judges=profiles.filter(p=>p.role==='judge');const attendanceMarkers=profiles.filter(p=>p.role==='attendance');const attendanceByTeam=new Map((attendanceRecords||[]).map((a:Row)=>[a.team_id,a]));const profileName=(id?:string|null)=>profiles.find(p=>p.id===id)?.name||'—';const occupation=(id:string)=>Number(counts.find((x:Row)=>x.problem_id===id)?.selected||0);const teamName=(id:string)=>teams.find(t=>t.id===id)?.name||'Team';const roundName=(id:string)=>rounds.find(t=>t.id===id)?.name||'Round';const problemName=(id:string)=>problems.find(t=>t.id===id)?.title||'Not selected';
const myAttendance:Row|null=needsParticipantAttendance&&team&&!attLookup.error&&Array.isArray(attLookup.data)
  ?(attLookup.data.find((a:Row)=>a.team_id===team.id)??null)
  :null;
const isCheckedIn=Boolean(myAttendance);
const attendanceGateNotice=role==='participant'&&team?.status==='approved'&&!isCheckedIn?(
  <section className="card attendance-gate-notice" role="status">
    <div className="row">
      <div className="stack" style={{gap:4}}>
        <h3>Event check-in required to participate</h3>
        <p>Present your event ticket QR code at the reception desk so an attendance marker can check your team in. Only checked-in teams can select problem statements and submit rounds.</p>
      </div>
      <a className="btn secondary" href={'/api/ticket/'+team.id}>Download ticket PDF</a>
    </div>
  </section>
):null;
const moduleHref='/' + role + '/' + section;
const searchValue=typeof q.search==='string'?q.search:'';
const roundOptions: [string,string][]=[['','All rounds'],...opts(rounds.slice().sort((a,b)=>a.position-b.position))];
const teamStatuses=['awaiting_payment','pending','approved','rejected','cancelled'];
const statusFilter={
  name:'status',label:'Registration status',
  value:teamStatuses.includes(q.status)?q.status:'',
  options:[['','All statuses'],...teamStatuses.map(x=>[x,x[0].toUpperCase()+x.slice(1)])] as [string,string][],
};
const roundFilter={
  name:'round',label:'Round',value:rounds.some(r=>r.id===q.round)?q.round:'',options:roundOptions,
};
const evaluationScope=rounds.some(r=>r.id===q.round)?q.round:'overall';
const evaluationTabs=<nav className="round-tabs records-round-tabs" aria-label="Evaluation rounds">
  {[{id:'overall',name:'Overall'},...rounds.slice().sort((a,b)=>a.position-b.position)].map(r=>{
    const filters=new URLSearchParams();
    if(r.id!=='overall') filters.set('round',r.id);
    if(searchValue) filters.set('search',searchValue);
    return <Link key={r.id} href={moduleHref+(filters.size?'?'+filters.toString():'')}
      aria-current={evaluationScope===r.id?'page':undefined}>{r.name}</Link>;
  })}
</nav>;
function teamCell(t:Row){return <span className="team-identity-inline"><TeamAvatar avatarId={t.avatar} teamName={t.name} size="xs"/><span>{t.name}</span></span>;}
function teamDetail(t:Row){const roster=members.filter(m=>m.team_id===t.id);const selected=problemName(selections.find(x=>x.team_id===t.id)?.problem_id);const checkIn=attendanceByTeam.get(t.id)||(role==='participant'&&team?.id===t.id?myAttendance:null);return <section className="card team-detail stack" key={t.id}>
 <header className="team-detail-header"><div className="team-identity-inline"><TeamAvatar avatarId={t.avatar} teamName={t.name} size="lg"/><div><h2>{t.name}</h2><p className="team-registration-id">{code(t)}</p></div></div>{t.status==='approved'&&['admin','attendance','participant'].includes(role)&&<a className="btn secondary" href={'/api/ticket/'+t.id}>Download ticket PDF</a>}</header>
 <dl className="team-overview"><div><dt>Registration status</dt><dd className="team-status">{t.status}</dd></div><div><dt>Participation</dt><dd className="team-status">{t.kind}</dd></div><div><dt>Team members</dt><dd>{roster.length}</dd></div><div><dt>Problem statement</dt><dd>{selected}</dd></div>{['admin','attendance','participant'].includes(role)&&<div><dt>Event attendance</dt><dd>{checkIn?'Checked in · '+shown(checkIn.checked_in_at,s.timezone):'Not checked in'}</dd></div>}</dl>
 {role==='participant'&&section==='team'&&<TeamAvatarEditor currentAvatar={t.avatar} teamName={t.name} kind={t.kind}/>}
 <div className="team-roster stack"><h3>Members</h3><Table headers={['Name','Email','Mobile number','College','Department','Year','Roll number']} rows={roster.map(m=>[m.name,m.email,m.phone,m.college,m.department,m.year,m.roll])}/></div>
 {role==='admin'&&section==='teams'&&t.status!=='awaiting_payment'&&<div className="team-management stack"><h3>Manage registration</h3><AdminForm action="registration" id={t.id}><Field name="name" label="Team name" value={t.name}/><Select name="status" label="Registration status" value={t.status} options={[t.status,'rejected','cancelled'].filter((status,index,all)=>all.indexOf(status)===index).map(x=>[x,x])}/></AdminForm></div>}
 {role==='admin'&&section==='attendance'&&checkIn&&<div className="team-management stack"><h3>Attendance control</h3><UndoAttendance teamId={t.id}/></div>}
 </section>;}
const showAttendanceCol=role==='admin'||role==='attendance';
const teamList=(role==='admin'||role==='judge'||role==='attendance')&&section==='teams'?(
  <RecordsTable label="Teams" columns={['Team name','Registration ID','Participation','Members','Status',...(showAttendanceCol?['Attendance']:[]),'Problem statement','Actions']}
    href={moduleHref} search={{value:searchValue,placeholder:'Search by team, ID, college or department…'}}
    filter={statusFilter} emptyMessage="No teams yet."
    actions={role==='admin'?<Link className="btn secondary" href="/api/export/registrations">Export CSV</Link>:undefined}
    records={teams.map(t=>{
      const roster=members.filter(m=>m.team_id===t.id);
      const problem=problemName(selections.find(x=>x.team_id===t.id)?.problem_id);
      const checkedIn=attendanceByTeam.has(t.id);
      return {
        id:t.id, filterValue:t.status,
        searchText:[t.name,code(t),t.kind,problem,checkedIn?'checked in':'not checked in',...roster.flatMap(m=>[m.name,m.college,m.department,m.year])].join(' '),
        cells:[teamCell(t),code(t),statusText(t.kind),roster.length,statusText(t.removal_pending?'removal pending':t.status),
          ...(showAttendanceCol?[<span key="att" className={'health-status '+(checkedIn?'health-ok':'leaderboard-unpublished')}>{checkedIn?'Checked in':'Pending'}</span>]:[]),
          problem,
          <div className="record-row-actions" key={t.id}>
            <RecordDialog title={t.name+' team profile'}>{teamDetail(t)}</RecordDialog>
            {role==='admin'&&<DeleteRecord kind="team" id={t.id} name={t.name}
              actionLabel={t.removal_pending?'Retry removal':t.status==='approved'?'Remove from event':'Remove registration'}/>}
          </div>],
      };
    })}
  />
):null;
const announcementsView=['announcements','dashboard'].includes(section)?<div className="stack">{announcements.map(a=><section className="card stack" key={a.id}><div className="row"><h2>{a.title}</h2>{statusText(a.priority)}</div><p style={{whiteSpace:'pre-wrap'}}>{a.message}</p><span className="muted">{shown(a.created_at,s.timezone)}</span>{role==='admin'&&<><details><summary>Edit announcement</summary>{announcementForm(a)}</details><div className="record-row-actions"><DeleteRecord kind="announcement" id={a.id} name={a.title}/></div></>}</section>)}{!announcements.length&&empty('No announcements yet.')}</div>:null;
function announcementForm(a:Row={}){return <AdminForm action="announcement" id={a.id} button={a.published?'Save changes':'Publish announcement'}>{a.id&&!a.published&&<input type="hidden" name="publish_draft" value="true"/>}<Field name="title" wide value={a.title}/><Field name="message" type="textarea" value={a.message}/><Select name="priority" label="Priority" value={a.priority} options={['normal','important','urgent'].map(x=>[x,x])}/><Select name="audience" label="Audience" value={a.audience} options={['all','participant','judge'].map(x=>[x,x])}/></AdminForm>}
function problemForm(p:Row={}){return <AdminForm action="problem" id={p.id} button={p.id?'Save changes':'Create problem statement'}><Field name="title" value={p.title}/><Field name="category" value={p.category}/><Field name="description" type="textarea" value={p.description}/><Field name="outcomes" label="Expected outcomes" type="textarea" value={p.outcomes} required={false}/><Field name="reference_url" label="Reference URL" type="url" value={p.reference_url} required={false}/><Field name="capacity" label="Team capacity" type="number" value={p.capacity||10}/></AdminForm>}
function roundForm(r:Row={}){return <AdminForm action="round" id={r.id} button={r.id?'Save changes':'Create round'}><Field name="name" value={r.name}/><Field name="position" type="number" min={1} value={r.position||rounds.length+1}/><Field name="instructions" type="textarea" value={r.instructions}/><Field name="starts_at" type="datetime-local" value={dt(r.starts_at)}/><Field name="deadline" type="datetime-local" value={dt(r.deadline)}/><Field name="max_marks" type="number" min={1} value={r.max_marks||100}/><Field name="judge_limit" label="Judge limit per team" type="number" min={1} value={r.judge_limit??''} required={false} placeholder="All assigned judges"/><Field name="formats" label="Allowed extensions (comma separated)" value={r.formats?.join(',')||'pdf,ppt,pptx,doc,docx,jpg,jpeg,png,webp,mp4,mov,webm,zip'}/><Field name="max_mb" type="number" min={1} value={r.max_mb||25}/><Field name="max_files" type="number" min={1} value={r.max_files||3}/></AdminForm>}
const roundControls=[
  ['published','Published'],['submissions_open','Submissions open'],
  ['evaluation_open','Evaluation open'],['completed','Completed'],
];
const registrationControls=[
  ['registration_open','Registration open'],['individual_allowed','Allow individuals'],
  ['team_allowed','Allow teams'],['allow_edit','Allow edits'],
];
function submissionView(sub:Row){const attachments=files.filter(f=>f.submission_id===sub.id);return <div className="stack"><div className="row"><h2>{sub.title}</h2>{statusText(sub.status)}</div><div><span className="muted">Project description</span><p style={{whiteSpace:'pre-wrap'}}>{sub.description}</p></div>{sub.links&&<div className="stack"><span className="muted">Project links</span>{String(sub.links).split(/\r?\n/).filter(Boolean).map((link,i)=>link.trim().startsWith('https://')||link.trim().startsWith('http://')?<a key={i} className="file" href={link.trim()} target="_blank" rel="noreferrer">{link}</a>:<p key={i}>{link}</p>)}</div>}<div className="stack"><h3>Attachments ({attachments.length})</h3>{attachments.length?attachments.map(f=><div className="row" key={f.id} style={{justifyContent:'space-between',border:'1px solid #e2e8f0',padding:12,borderRadius:8}}><div><strong>{f.name}</strong><p className="muted">{Math.max(1,Math.round(Number(f.size_bytes)/1024))} KB</p></div><div className="row"><a className="btn secondary" href={'/api/files/'+f.id} target="_blank" rel="noreferrer">Open file</a><a className="btn secondary" href={'/api/files/'+f.id+'?download=1'}>Download</a></div></div>):<p>No attachments submitted.</p>}</div></div>}
let body:React.ReactNode;
if(role==='admin')switch(section){case 'dashboard':body=<><Metrics items={[["Participant accounts",profiles.filter(p=>p.role==='participant').length],['Registered participants',members.filter(member=>teams.some(team=>team.id===member.team_id&&team.status==='approved')).length],['Teams',teams.filter(team=>team.status==='approved').length],['Awaiting payment',teams.filter(t=>t.status==='awaiting_payment').length],['Published problems',problems.filter(p=>p.published).length],['Active rounds',rounds.filter(r=>r.submissions_open&&r.published).length],['Judges',judges.length],['Submissions',submissions.length],['Evaluations',evaluations.filter(e=>e.submitted).length]]}/><div className="grid"><section className="card stack"><h2>Problem occupancy</h2>{problems.map(p=><div className="stack" key={p.id}><div className="row"><span>{p.title}</span><span>{occupation(p.id)}/{p.capacity}</span></div><div className="progress"><div style={{width:`${Math.min(100,occupation(p.id)/p.capacity*100)}%`}}/></div></div>)}{!problems.length&&<p>No problem statements created.</p>}</section><section className="card stack"><h2>Upcoming deadlines</h2>{rounds.filter(r=>new Date(r.deadline)>new Date()).map(r=><p key={r.id}>{r.name} · {shown(r.deadline,s.timezone)}</p>)}{!rounds.length&&<p>No rounds created.</p>}</section></div></>;break;
case 'registrations': {
  const registrations=teams.slice().sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
  body=<RecordsTable label="Registrations"
    columns={['Registration ID','Participation','Registration status','Payment status','Submitted','Actions']}
    href={moduleHref} search={{value:searchValue,placeholder:'Search by registration ID.'}}
    emptyMessage="No registrations yet."
    records={registrations.map(registration=>{
      const paidAt=registrationPayments?.get(registration.id);
      const paymentStatus=paidAt?'Completed':!registrationPayments?'Unavailable':
        registrationPayments.has(registration.id)||registration.status==='awaiting_payment'?'Pending':'No payment record';
      return {id:registration.id,searchText:code(registration),cells:[
        code(registration),statusText(registration.kind),statusText(registration.removal_pending?'removal pending':registration.status),
        <span key="payment" className={'health-status '+(paidAt?'health-ok':'health-attention')}
          title={paidAt?shown(paidAt,s.timezone):undefined}>{paymentStatus}</span>,
        <time key="requested" dateTime={registration.created_at}>{shown(registration.created_at,s.timezone)}</time>,
        <div key="detail" className="record-row-actions">
          <RecordDialog title={registration.name+' registration'}>{teamDetail(registration)}</RecordDialog>
          <DeleteRecord kind="team" id={registration.id} name={registration.name}
            actionLabel={registration.removal_pending?'Retry removal':registration.status==='approved'?'Remove from event':'Remove registration'}/>
        </div>,
      ]};
    })}/>;
  break;
}
case 'teams':body=teamList;break;
case 'attendance': {
  const checkedInEntries=(attendanceRecords||[])
    .slice()
    .sort((a:Row,b:Row)=>Date.parse(b.checked_in_at)-Date.parse(a.checked_in_at));
  body=<div className="stack">
    <RecordsTable label="Attendance"
      columns={['Team name','Registration ID','Participants','Participation','Checked in at','Marked by','Actions']}
      href={moduleHref} search={{value:searchValue,placeholder:'Search by team, ID, participant or marker…'}}
      emptyMessage="No participants have marked their attendance yet."
      actions={<RecordDialog key={q.add?q.error:q.added||'add-attendance-marker'} title="Add Attendance Markers" action="Add Attendance Markers" primary initialOpen={q.add==='1'}>
        <section className="record-detail stack">
          <h2>Add Attendance Markers</h2>
          {q.add==='1'&&q.error&&<p className="error" role="alert">{q.error}</p>}
          <AdminForm action="attendance_marker" button="Create attendance marker">
            <Field name="name" label="Full name"/>
            <Field name="email" type="email"/>
            <Field name="phone" label="Mobile number" type="tel"/>
            <Field name="password" label="Password" type="password" minLength={8}/>
          </AdminForm>
        </section>
      </RecordDialog>}
      records={checkedInEntries.flatMap((entry:Row)=>{
        const t=teams.find(item=>item.id===entry.team_id);
        if(!t) return [];
        const roster=members.filter(m=>m.team_id===t.id);
        const participantNames=roster.map(m=>m.name).join(', ')||'—';
        const marker=profileName(entry.marked_by);
        return [{
          id:t.id,
          searchText:[t.name,code(t),t.kind,participantNames,marker,...roster.flatMap(m=>[m.email,m.college,m.department])].join(' '),
          cells:[
            teamCell(t),code(t),participantNames,statusText(t.kind),
            shown(entry.checked_in_at,s.timezone),marker,
            <div className="record-row-actions" key={t.id}>
              <RecordDialog title={t.name+' attendance details'}>{teamDetail(t)}</RecordDialog>
            </div>,
          ],
        }];
      })}
    />
    <RecordsTable label="Attendance markers"
      columns={['Name','Email','Mobile number','Active','Actions']}
      emptyMessage="No attendance markers created yet. Use Add Attendance Markers above to create one."
      records={attendanceMarkers.map(marker=>({
        id:marker.id,
        cells:[
          marker.name,marker.email,marker.phone||'—',
          <InstantToggle key={marker.id} group="attendance_marker" id={marker.id} field="active" label={marker.active?'Active':'Inactive'} value={Boolean(marker.active)}/>,
          <DeleteRecord key={'delete-'+marker.id} kind="attendance_marker" id={marker.id} name={marker.name}/>,
        ],
      }))}
    />
  </div>;
  break;
}
case 'problem-statements': {
  const publishedCount=problems.filter(p=>p.published).length;
  const hasDrafts=publishedCount<problems.length;
  const publicationFilter={
    name:'status',label:'Publication status',value:['published','draft'].includes(q.status)?q.status:'',
    options:[['','All statuses'],['published','Published'],['draft','Draft']] as [string,string][],
  };
  body=<>
    <section className="card stack">
      <div className="row">
        <div><h2>Problem statement controls</h2><p>Publish statements for participants to view, then enable selection when ready.</p></div>
        <RecordDialog key={q.add?q.error:q.added||'add-problem'} title="Add problem statement" action="Add problem statement" primary initialOpen={q.add==='1'}>
          <section className="record-detail stack">
            <h2>Add problem statement</h2>
            {q.add==='1'&&q.error&&<p className="error" role="alert">{q.error}</p>}
            {problemForm()}
          </section>
        </RecordDialog>
      </div>
      <div className="row" style={{justifyContent:'flex-start'}}>
        {(hasDrafts||problems.length===0)&&<form key="publish" action={saveAdmin}>
          <input type="hidden" name="action" value="problem_publish_all"/>
          <PendingButton disabled={!hasDrafts}>Publish problem statements</PendingButton>
        </form>}
        {publishedCount>0&&<form key="unpublish" action={saveAdmin}>
          <input type="hidden" name="action" value="problem_unpublish_all"/>
          <PendingButton className="btn secondary">Unpublish problem statements</PendingButton>
        </form>}
        <form action={saveAdmin}>
          <input type="hidden" name="action" value="problem_selection_gate"/>
          <input type="hidden" name="enabled" value={String(!s.selection_open)}/>
          <PendingButton className={s.selection_open?'btn secondary':'btn'}>{s.selection_open?'Disable selection':'Enable selection'}</PendingButton>
        </form>
      </div>
      <p className="muted" aria-live="polite">{publishedCount} of {problems.length} problem statements published. {publishedCount===0?'Hidden from participants.':s.selection_open?'Selection enabled.':'View only.'}</p>
    </section>
    <RecordsTable label="Problem statements" columns={['Problem statement','Category','Team capacity','Status','Actions']}
      href={moduleHref} search={{value:searchValue,placeholder:'Search by problem or category…'}}
      filter={publicationFilter} emptyMessage="No problem statements yet."
      records={problems.map(problem=>{
        const status=problem.published?'published':'draft';
        return {
          id:problem.id,filterValue:status,searchText:[problem.title,problem.category].join(' '),
          cells:[problem.title,problem.category||'—',occupation(problem.id)+' / '+problem.capacity,statusText(status),
            <div className="record-row-actions" key={problem.id}>
              <RecordDialog title={problem.title}>
                <section className="record-detail stack">
                  <h2>{problem.title}</h2>
                  <p className="muted">{problem.category} · {status} · {occupation(problem.id)} / {problem.capacity} teams</p>
                  {problemForm(problem)}
                  <div className="stack">
                    <h3>Selected teams</h3>
                    <p>{selections.filter(selection=>selection.problem_id===problem.id).map(selection=>teamName(selection.team_id)).join(', ')||'None'}</p>
                  </div>
                  {!problem.published&&<form action={saveAdmin}>
                    <input type="hidden" name="action" value="problem_publication"/>
                    <input type="hidden" name="id" value={problem.id}/>
                    <input type="hidden" name="published" value="true"/>
                    <PendingButton>Publish problem statement</PendingButton>
                  </form>}
                </section>
              </RecordDialog>
              <DeleteRecord kind="problem" id={problem.id} name={problem.title}/>
            </div>,
          ],
        };
      })}/>
  </>;
  break;
}
case 'rounds': {
  const states=['draft','published','active','evaluating','completed'];
  const filter={
    name:'status',label:'Round status',value:states.includes(q.status)?q.status:'',
    options:[['','All statuses'],...states.map(state=>[state,state[0].toUpperCase()+state.slice(1)])] as [string,string][],
  };
  body=<RecordsTable label="Rounds" columns={['Round','Order','Deadline','Max marks','Judge limit','Status','Actions']}
    href={moduleHref} search={{value:searchValue,placeholder:'Search by round name…'}} filter={filter}
    emptyMessage="No rounds yet."
    actions={<RecordDialog key={q.add?q.error:q.added||'add-round'} title="Add round" action="Add round" primary initialOpen={q.add==='1'}>
      <section className="record-detail stack">
        <h2>Add round</h2>
        {q.add==='1'&&q.error&&<p className="error" role="alert">{q.error}</p>}
        {roundForm()}
      </section>
    </RecordDialog>}
    records={rounds.slice().sort((a,b)=>a.position-b.position).map(round=>{
      const status=round.completed?'completed':round.evaluation_open?'evaluating':round.submissions_open?'active':round.published?'published':'draft';
      const roundAssignments=assignments.filter(assignment=>assignment.round_id===round.id);
      const judgeLimitText=round.judge_limit?`${round.judge_limit} / team`:'All assigned';
      return {
        id:round.id,filterValue:status,searchText:round.name,
        cells:[round.name,round.position,shown(round.deadline,s.timezone),round.max_marks,judgeLimitText,statusText(status),
          <div className="record-row-actions" key={round.id}>
            <RecordDialog title={round.name}>
              <section className="record-detail stack">
                <h2>{round.name}</h2>
                <section className="switch-section">
                  <h3>Round controls</h3>
                  <div className="fields">{roundControls.map(([field,label])=><InstantToggle key={field} group="round" id={round.id} field={field} label={label} value={Boolean(round[field])}/>)}</div>
                </section>
                <details><summary>Edit round details</summary>{roundForm(round)}</details>
                <details>
                  <summary>Assign judges ({roundAssignments.length} assigned · {round.judge_limit?`Limit ${round.judge_limit}/team`:'No limit'})</summary>
                  <AdminForm action="round_judge_limit" id={round.id} button="Save judge limit">
                    <Field
                      name="judge_limit"
                      label="Judges required per team (leave blank for all assigned)"
                      type="number"
                      min={1}
                      value={round.judge_limit??''}
                      required={false}
                      placeholder="All assigned judges"
                    />
                  </AdminForm>
                  <AdminForm action="assignment" button="Assign judge" disabled={!judges.length}>
                    <input type="hidden" name="round_id" value={round.id}/>
                    <Select label="Judge" name="judge_id" options={opts(judges)}/>
                  </AdminForm>
                  {roundAssignments.map(assignment=><form action={saveAdmin} className="row" key={assignment.judge_id}>
                    <input type="hidden" name="action" value="remove_assignment"/>
                    <input type="hidden" name="round_id" value={round.id}/>
                    <input type="hidden" name="judge_id" value={assignment.judge_id}/>
                    <span>{judges.find(judge=>judge.id===assignment.judge_id)?.name}</span>
                    <PendingButton className="btn secondary">Remove</PendingButton>
                  </form>)}
                </details>
                <details>
                  <summary>Eligible teams</summary>
                  <AdminForm action="eligibility" button="Add eligibility">
                    <input type="hidden" name="round_id" value={round.id}/>
                    <Select label="Team" name="team_id" options={[['all','All approved teams'],...opts(teams.filter(team=>team.status==='approved'))]}/>
                  </AdminForm>
                  {eligible.filter(entry=>entry.round_id===round.id).map(entry=><form action={saveAdmin} className="row" key={entry.team_id}>
                    <input type="hidden" name="action" value="remove_eligibility"/>
                    <input type="hidden" name="round_id" value={round.id}/>
                    <input type="hidden" name="team_id" value={entry.team_id}/>
                    <span>{teamName(entry.team_id)}</span>
                    <PendingButton className="btn secondary">Remove</PendingButton>
                  </form>)}
                </details>
              </section>
            </RecordDialog>
            <DeleteRecord kind="round" id={round.id} name={round.name}/>
          </div>,
        ],
      };
    })}/>;
  break;
}
case 'judges':body=<RecordsTable label="Judges" columns={['Name','Email','Organization','Assigned rounds','Active','Actions']}
  href={moduleHref} search={{value:searchValue,placeholder:'Search by judge, email or organization…'}} emptyMessage="No judges yet."
  actions={<RecordDialog key={q.error||q.added||'add-judge'} title="Add judge" action="Add judge" primary initialOpen={Boolean(q.error)}>
    <section className="record-detail stack">
      <h2>Add judge</h2>
      {q.error&&<p className="error" role="alert">{q.error}</p>}
      <AdminForm action="judge" button="Create judge">
        <Field name="name" label="Full name"/><Field name="email" type="email"/><Field name="phone" type="tel"/>
        <Field name="designation"/><Field name="organization"/>
        <Field name="password" label="Password" type="password" minLength={8}/>
      </AdminForm>
    </section>
  </RecordDialog>}
  records={judges.map(j=>({
    id:j.id,searchText:[j.name,j.email,j.organization,j.designation].join(' '),
    cells:[j.name,j.email,j.organization||'—',assignments.filter(a=>a.judge_id===j.id).length,
      <InstantToggle key={j.id} group="judge" id={j.id} field="active" label={j.active?'Active':'Inactive'} value={Boolean(j.active)}/>,
      <DeleteRecord key={'delete-'+j.id} kind="judge" id={j.id} name={j.name}/>],
  }))}/>;break;
case 'submissions':body=<RecordsTable label="Submissions"
  columns={['Project','Team','Round','Status','Updated','Actions']}
  href={moduleHref} search={{value:searchValue,placeholder:'Search by project, team or round…'}} filter={roundFilter}
  emptyMessage="No submissions yet." records={submissions.map(sub=>({
    id:sub.id,filterValue:sub.round_id,
    searchText:[sub.title,teamName(sub.team_id),roundName(sub.round_id),sub.status].join(' '),
    cells:[sub.title,teamName(sub.team_id),roundName(sub.round_id),statusText(sub.status),shown(sub.updated_at,s.timezone),
      <RecordDialog title={sub.title} key={sub.id}>
        <section className="record-detail stack">
          <p>{teamName(sub.team_id)} · {roundName(sub.round_id)}</p>{submissionView(sub)}
        </section>
      </RecordDialog>],
  }))}/>;break;
case 'evaluations': {
  const roundOrder=new Map(rounds.map(round=>[round.id,Number(round.position)]));
  const scores=roundScores(rounds,eligible,assignments,evaluations,[],evaluationScope)
    .sort((a,b)=>(roundOrder.get(a.round_id)??0)-(roundOrder.get(b.round_id)??0)||
      teamName(a.team_id).localeCompare(teamName(b.team_id)));
  body=<>{evaluationTabs}<RecordsTable label="Evaluations"
    columns={['Team','Round','Average score','Judges submitted']} href={moduleHref}
    search={{value:searchValue,placeholder:'Search by team or round.'}}
    scope={evaluationScope==='overall'?undefined:{name:'round',value:evaluationScope}}
    emptyMessage="No teams assigned for this view."
    records={scores.map(score=>{
      const name=teamName(score.team_id);
      return {
        id:score.round_id+'-'+score.team_id,
        searchText:[name,score.round].join(' '),
        cells:[name,score.round,score.average??'—',score.evaluated+' / '+score.expected],
      };
    })}/></>;
  break;
}
case 'leaderboard': {
  const orderedRounds=orderRounds(rounds).map(round=>({
    id:round.id,
    name:String(round.name),
    position:Number(round.position??0),
    max_marks:Number(round.max_marks??100),
  }));
  const roster=leaderboardRoster(teams,rounds,eligible,assignments,evaluations,overrides,'overall');
  const teamRows=roster.map(entry=>{
    const roundMap:Record<string,{
      roundId:string;score:number|null;average:number|null;complete:boolean;
      overridden:boolean;overrideReason:string|null;evaluated:number;expected:number;
    }>={};
    for(const score of entry.scores){
      roundMap[score.round_id]={
        roundId:score.round_id,
        score:score.score,
        average:score.average,
        complete:score.complete,
        overridden:score.overridden,
        overrideReason:score.overrideReason,
        evaluated:score.evaluated,
        expected:score.expected,
      };
    }
    return {
      id:entry.id,
      code:code(entry),
      name:entry.name,
      avatar:entry.avatar??null,
      rank:entry.rank,
      total:entry.score,
      rounds:roundMap,
    };
  });
  const overallPub=pubs.find(p=>p.scope==='overall');
  const publication=(overallPub?.published?overallPub:null)??pubs.find(p=>p.published);
  const savedConfig=parsePublishedLeaderboard(overallPub?.entries??publication?.entries);
  body=<AdminLeaderboard
    rounds={orderedRounds}
    teams={teamRows}
    published={Boolean(publication?.published)}
    initialSearch={searchValue}
    initialPublishConfig={{
      mode:savedConfig.mode,
      roundIds:savedConfig.roundIds,
      includeTotal:savedConfig.includeTotal,
      publishScoreboard:savedConfig.publishScoreboard,
      podiumEnabled:savedConfig.podiumEnabled,
      revealedPlaces:savedConfig.revealedPlaces,
      podiumVisibility:savedConfig.podiumVisibility,
      scoreboardVisibility:savedConfig.scoreboardVisibility,
    }}
  />;
  break;
}
case 'feedbacks': {
  const orderedRounds=orderRounds(rounds).map(round=>({
    id:round.id,
    name:String(round.name),
    position:Number(round.position??0),
  }));
  const teamById=new Map(teams.map(t=>[t.id,t]));
  const roundById=new Map(rounds.map(r=>[r.id,r]));
  const feedbackItems=((roundFeedbacks||[]) as Row[])
    .slice()
    .sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at))
    .map(fb=>{
      const t=teamById.get(fb.team_id);
      const r=roundById.get(fb.round_id);
      return {
        id:String(fb.id),
        round_id:String(fb.round_id),
        roundName:r?String(r.name):'Round',
        team_id:String(fb.team_id),
        teamName:t?String(t.name):'Team',
        teamCode:t?code(t):'—',
        teamAvatar:t?.avatar??null,
        problem_rating:Number(fb.problem_rating||0),
        difficulty_level:(fb.difficulty_level||'moderate') as DifficultyLevel,
        judge_rating:Number(fb.judge_rating||0),
        hackathon_rating:Number(fb.hackathon_rating||0),
        platform_rating:Number(fb.platform_rating||0),
        comments:String(fb.comments||''),
        created_at:String(fb.created_at||''),
        createdLabel:shown(fb.created_at,s.timezone),
      };
    });
  const evaluatedPairs=new Set<string>();
  const evaluatedByRound=new Map<string,Set<string>>();
  for(const ev of evaluations){
    if(!ev.submitted) continue;
    evaluatedPairs.add(`${ev.round_id}:${ev.team_id}`);
    const bucket=evaluatedByRound.get(ev.round_id)??new Set<string>();
    bucket.add(ev.team_id);
    evaluatedByRound.set(ev.round_id,bucket);
  }
  const evaluatedPairsByRound:Record<string,number>={};
  for(const [rid,set] of evaluatedByRound.entries()){
    evaluatedPairsByRound[rid]=set.size;
  }
  body=<AdminFeedbackAnalytics
    feedbacks={feedbackItems}
    rounds={orderedRounds}
    evaluatedPairsByRound={evaluatedPairsByRound}
    totalEvaluatedPairs={evaluatedPairs.size}
  />;
  break;
}
case 'support': {
  const profileById=new Map(profiles.map(p=>[p.id,p]));
  const teamById=new Map(teams.map(t=>[t.id,t]));
  const teamByOwner=new Map(teams.map(t=>[t.owner,t]));
  const messagesByTicket=new Map<string,Row[]>();
  for(const m of (supportMessages||[]) as Row[]){
    const bucket=messagesByTicket.get(m.ticket_id)??[];
    bucket.push(m);
    messagesByTicket.set(m.ticket_id,bucket);
  }
  const ticketItems:SupportTicketItem[]=((supportTickets||[]) as Row[])
    .slice()
    .sort((a,b)=>Date.parse(b.updated_at||b.created_at)-Date.parse(a.updated_at||a.created_at))
    .map(t=>{
      const participantProfile=profileById.get(t.participant_id);
      const tRow=(t.team_id?teamById.get(t.team_id):null)??teamByOwner.get(t.participant_id)??null;
      const msgs=(messagesByTicket.get(t.id)||[])
        .slice()
        .sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at))
        .map(m=>{
          const senderProfile=profileById.get(m.sender_id);
          const senderRole=m.sender_role==='admin'?'admin':'participant';
          return {
            id:String(m.id),
            senderRole:senderRole as 'admin'|'participant',
            senderName:senderProfile?.name||(senderRole==='admin'?'Admin':'Participant'),
            senderAvatar:senderRole==='admin'?(senderProfile?.avatar_url??null):null,
            body:String(m.body||''),
            createdAt:String(m.created_at||''),
            createdLabel:shown(m.created_at,s.timezone),
          };
        });
      return {
        id:String(t.id),
        subject:String(t.subject||'Support request'),
        category:String(t.category||'general'),
        status:(t.status==='replied'||t.status==='resolved'?t.status:'open') as SupportStatus,
        createdAt:String(t.created_at||''),
        updatedAt:String(t.updated_at||t.created_at||''),
        updatedLabel:shown(t.updated_at||t.created_at,s.timezone),
        participantName:participantProfile?.name||'Participant',
        participantEmail:participantProfile?.email||'',
        teamName:tRow?.name??null,
        teamCode:tRow?code(tRow):null,
        teamAvatar:tRow?.avatar??null,
        messages:msgs,
      };
    });
  body=<AdminSupportInbox tickets={ticketItems}/>;
  break;
}
case 'announcements':body=<><section className="card stack"><h2>New announcement</h2>{announcementForm()}</section>{announcementsView}</>;break;
case 'settings':{
  const {data:invite,error:inviteError}=await client.rpc('get_registration_group_invite').maybeSingle<RegistrationGroupInvite>();
  body=<>{inviteError
    ?<section className="card stack"><h2>Participant group invite</h2><p>Group invite settings are unavailable. Check that the group invite database migration has been applied.</p></section>
    :<GroupInviteSettings key={invite?.revision??'new-group-invite'} invite={invite}/>}<section className="card stack"><h2>Hackathon countdown</h2><p>Save the end time in IST, then publish the countdown. Switch it off to hide the timer and keep the saved end time.</p><AdminForm action="countdown" button="Save countdown"><Field name="countdown_ends_at" label="Countdown end time (IST)" value={dt(s.countdown_ends_at)} type="datetime-local" required={false}/></AdminForm><div className="fields"><InstantToggle group="settings" field="countdown_published" label="Publish countdown" value={Boolean(s.countdown_published)}/></div></section><section className="card stack switch-section"><h2>Registration controls</h2><p>{registrationAvailability(s).message}</p><p className="muted">Registration follows the start and end times below. Leave either blank to remove that time limit.</p><div className="fields">{registrationControls.map(([field,label])=><InstantToggle key={field} group="settings" field={field} label={label} value={Boolean(s[field])}/>)}</div><h2>Problem selection controls</h2><div className="fields"><InstantToggle group="settings" field="selection_open" label="Enable selection" value={Boolean(s.selection_open)}/><InstantToggle group="settings" field="allow_change" label="Allow selection changes" value={Boolean(s.allow_change)}/></div></section><section className="card stack"><div className="row"><div><h2>Event configuration</h2><p className="muted">Creating an event stores its folder in the Event Library module where you can view stored details or switch it between Live and Completed.</p></div><Link className="btn secondary" href="/admin/event-library">Open Event Library</Link></div><AdminForm action="settings" button="Create event"><FormSection title="Event information"><Field name="name" label="Event name" value={s.name} required={true}/><Field name="tagline" value={s.tagline} required={false}/><Field name="description" type="textarea" value={s.description} required={false}/><Field name="venue" value={s.venue} required={false}/><Field name="email" label="Contact email" value={s.email} required={false}/><Field name="timezone" value={s.timezone} required={false}/><Field name="event_date" value={dt(s.event_date)} type="datetime-local" required={false}/></FormSection><FormSection title="Registration settings"><Field name="registration_start" label="Registration start (IST)" value={dt(s.registration_start)} type="datetime-local" required={false}/><Field name="registration_end" label="Registration end (IST)" value={dt(s.registration_end)} type="datetime-local" required={false}/><Field name="min_team" label="Minimum team size" type="number" value={s.min_team}/><Field name="max_team" label="Maximum team size" type="number" value={s.max_team}/></FormSection><FormSection title="Public event content"><Field name="sponsors" value={s.sponsors} required={false} wide/>{['rules','prizes','timeline','faq'].map(k=><Field key={k} name={k} label={k==='faq'?'FAQ':undefined} type="textarea" value={s[k]} required={false}/>)}</FormSection></AdminForm></section></>;break;}}
else if(role==='participant'){
const participantTeamBanner=team?(
  <div className="card team-identity-bar">
    <div className="team-identity-inline">
      <TeamAvatar avatarId={team.avatar} teamName={team.name} size="md"/>
      <div>
        <strong>{team.name}</strong>
        <p className="muted">{code(team)} · <span className="team-status">{team.status}</span>{isCheckedIn?' · Checked in':''}</p>
      </div>
    </div>
    <Link className="records-action" href="/participant/team">View team</Link>
  </div>
):null;
switch(section){case 'dashboard':body=<><section className="card stack"><div className="team-identity-inline">{team&&<TeamAvatar avatarId={team.avatar} teamName={team.name} size="lg"/>}<div className="stack" style={{gap:4}}><h2>Welcome, {profile.name}</h2><p>{team?`${code(team)} · ${team.name} · ${team.status.replaceAll('_',' ')}`:'You have not registered for the hackathon yet.'}</p></div></div><div className="row" style={{justifyContent:'flex-start'}}><Link className="btn" href={team&&team.status!=='awaiting_payment'?'/participant/problem-statements':'/participant/register'}>{team?.status==='awaiting_payment'?'Resume payment':team?'View problem statements':'Register for Hackathon'}</Link>{team?.status==='approved'&&<a className="btn secondary" href={'/api/ticket/'+team.id}>Download ticket PDF</a>}</div></section>{attendanceGateNotice}<Metrics items={[["Registration",team?.status||'Not registered'],['Event check-in',team?.status==='approved'?(isCheckedIn?'Checked in':'Pending'):'—'],['Eligible rounds',rounds.length],['Submissions',submissions.length]]}/><section className="card stack"><h2>Selected problem</h2><p>{problemName(selections[0]?.problem_id)}</p><h2>Published problem statements</h2>{statusText(s.selection_open?'Selection open':'View only')}{problems.filter(p=>p.published).map(p=><div key={p.id} className="row"><span>{p.title} · {p.category}</span><span className="muted">{Math.max(0,p.capacity-occupation(p.id))} slots</span></div>)}{!problems.some(p=>p.published)&&<p>No published problem statements yet.</p>}<Link className="btn secondary" href="/participant/problem-statements">View problem statements</Link><h2>Upcoming rounds</h2>{rounds.map(r=><p key={r.id}>{r.name} · {shown(r.deadline,s.timezone)}</p>)}</section>{announcementsView}</>;break;
case 'register':{
  const availability=registrationAvailability(s);
  const registrationProps={profile:{name:profile.name,email:profile.email,phone:profile.phone||''},min:s.min_team,max:s.max_team,individual:s.individual_allowed,team:s.team_allowed,feePaise:registrationFeePaise()};
  body=team?.status==='awaiting_payment'?<Registration {...registrationProps} pendingPayment/>:team?<RecordsTable label="Registration"
  columns={['Team or participant','Registration ID','Participation','Status','Actions']}
  records={[{id:team.id,cells:[teamCell(team),code(team),statusText(team.kind),statusText(team.status),
    <Link className="records-action" key="team" href="/participant/team">View my team</Link>]}]}/>
  :availability.open
    ?<Registration {...registrationProps}/>
    :empty(availability.message);break;}
case 'team':body=team?.status==='awaiting_payment'?<section className="card stack"><h2>Awaiting payment</h2><Link className="btn" href="/participant/register">Resume payment</Link></section>:team?teamDetail(team):empty('Register first to create your team.');break;
case 'problem-statements':body=<>{participantTeamBanner}{attendanceGateNotice}<div className="problem-grid">{problems.filter(p=>p.published).map(p=><article className="card problem-card" key={p.id}><div className="problem-card-head"><h2>{p.title}</h2>{p.category&&<p className="card-meta">{p.category}</p>}</div><p className="card-description">{p.description}</p>{p.outcomes&&<div className="card-outcome"><h3>Expected outcomes</h3><p>{p.outcomes}</p></div>}{p.reference_url&&<a className="file" href={p.reference_url}>Reference material</a>}<div className="problem-capacity"><div className="row"><span>{occupation(p.id)>=p.capacity?'No slots available':'Available slots'}</span><strong>{Math.max(0,p.capacity-occupation(p.id))} / {p.capacity}</strong></div><div className="progress"><div style={{width:`${Math.min(100,occupation(p.id)/Math.max(1,p.capacity)*100)}%`}}/></div></div><div className="card-actions"><SelectionForm id={p.id} selected={selections[0]?.problem_id===p.id} open={s.selection_open} disabled={team?.status!=='approved'||!isCheckedIn||!s.selection_open||occupation(p.id)>=p.capacity||!!selections.length&&!s.allow_change||selections[0]?.problem_id===p.id}/></div></article>)}{!problems.length&&empty('Problem statements have not been published yet.')}</div></>;break;
case 'rounds':body=<>{participantTeamBanner}{attendanceGateNotice}{rounds.map(r=>{const sub=submissions.find(x=>x.round_id===r.id);const open=isCheckedIn&&r.submissions_open&&new Date(r.starts_at)<=new Date()&&new Date(r.deadline)>=new Date()&&!r.completed;return <section className="card stack" key={r.id}><div className="row"><h2>{r.name}</h2>{statusText(open?'open':'locked')}</div><p>{r.instructions}</p><p>Deadline: {shown(r.deadline,s.timezone)} · Max marks: {r.max_marks}</p>{sub&&submissionView(sub)}{open&&<Submission round={r} existing={sub}/>}</section>;})}{!rounds.length&&empty('No eligible rounds have been published yet.')}</>;break;
case 'submissions':body=<>{participantTeamBanner}{attendanceGateNotice}<RecordsTable label="My submissions"
  columns={['Round','Project','Status','Deadline','Actions']} href={moduleHref}
  search={{value:searchValue,placeholder:'Search by round or project…'}} filter={roundFilter}
  emptyMessage="No eligible rounds have been published yet." records={rounds.map(r=>{
    const sub=submissions.find(x=>x.round_id===r.id);
    const now=Date.now();
    const open=isCheckedIn&&r.submissions_open&&new Date(r.starts_at).getTime()<=now&&new Date(r.deadline).getTime()>=now&&!r.completed;
    const status=sub?.status||(open?'Not started':'Locked');
    return {id:r.id,filterValue:r.id,searchText:[r.name,sub?.title,status].join(' '),
      cells:[r.name,sub?.title||'—',statusText(status),shown(r.deadline,s.timezone),
        <RecordDialog key={r.id} title={r.name} action={open?(sub?'Edit submission':'Start submission'):'View round'}>
          <section className="record-detail stack">
            <h2>{r.name}</h2><p>{r.instructions}</p>
            <p className="muted">Deadline {shown(r.deadline,s.timezone)} · {r.max_marks} marks</p>
            {sub&&submissionView(sub)}{open&&<Submission round={r} existing={sub}/>}
          </section>
        </RecordDialog>]};
  })}/></>;break;
case 'leaderboard': {
  const initialPublications=(pubs as Row[])
    .filter(publication=>publication.published)
    .map(publication=>({
      id:String(publication.id),
      scope:String(publication.scope||'overall'),
      published:Boolean(publication.published),
      published_at:publication.published_at??null,
      entries:publication.entries,
    })) as PublishedBoardRow[];
  const roundMeta=rounds.map(r=>({id:String(r.id),name:String(r.name),position:Number(r.position??0)}));
  const viewerTeamId=!participantTeamLookup.error&&participantTeamLookup.data?.id?String(participantTeamLookup.data.id):null;
  body=<ParticipantLeaderboardLive initialPublications={initialPublications} rounds={roundMeta} viewerTeamId={viewerTeamId}/>;
  break;
}
case 'announcements':body=announcementsView;break;
case 'support': {
  const myTicketsRaw=((supportTickets||[]) as Row[]).filter(t=>t.participant_id===user.id);
  const myTicketIds=new Set(myTicketsRaw.map(t=>t.id));
  const myMessagesRaw=((supportMessages||[]) as Row[]).filter(m=>myTicketIds.has(m.ticket_id));
  const adminSenderIds=[...new Set(myMessagesRaw.filter(m=>m.sender_role==='admin'&&m.sender_id).map(m=>String(m.sender_id)))];
  const adminSenderMap=new Map<string,{name:string;avatar_url:string|null}>();
  if(adminSenderIds.length){
    const service=adminClient();
    const adminProfilesRes=await service.from('profiles').select('id,name,avatar_url').in('id',adminSenderIds);
    if(adminProfilesRes.error){
      const fallbackRes=await service.from('profiles').select('id,name').in('id',adminSenderIds);
      if(!fallbackRes.error&&fallbackRes.data){
        for(const p of fallbackRes.data) adminSenderMap.set(String(p.id),{name:String(p.name||'Admin'),avatar_url:null});
      }
    }else if(adminProfilesRes.data){
      for(const p of adminProfilesRes.data) adminSenderMap.set(String(p.id),{name:String(p.name||'Admin'),avatar_url:(p.avatar_url as string|null)??null});
    }
  }
  const messagesByTicket=new Map<string,Row[]>();
  for(const m of myMessagesRaw){
    const bucket=messagesByTicket.get(m.ticket_id)??[];
    bucket.push(m);
    messagesByTicket.set(m.ticket_id,bucket);
  }
  const ticketItems:SupportTicketItem[]=myTicketsRaw
    .slice()
    .sort((a,b)=>Date.parse(b.updated_at||b.created_at)-Date.parse(a.updated_at||a.created_at))
    .map(t=>{
      const msgs=(messagesByTicket.get(t.id)||[])
        .slice()
        .sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at))
        .map(m=>{
          const senderRole=m.sender_role==='admin'?'admin':'participant';
          const adminMeta=senderRole==='admin'?adminSenderMap.get(String(m.sender_id)):null;
          return {
            id:String(m.id),
            senderRole:senderRole as 'admin'|'participant',
            senderName:senderRole==='admin'?(adminMeta?.name||'Admin'):profile.name,
            senderAvatar:senderRole==='admin'?(adminMeta?.avatar_url??null):null,
            body:String(m.body||''),
            createdAt:String(m.created_at||''),
            createdLabel:shown(m.created_at,s.timezone),
          };
        });
      return {
        id:String(t.id),
        subject:String(t.subject||'Support request'),
        category:String(t.category||'general'),
        status:(t.status==='replied'||t.status==='resolved'?t.status:'open') as SupportStatus,
        createdAt:String(t.created_at||''),
        updatedAt:String(t.updated_at||t.created_at||''),
        updatedLabel:shown(t.updated_at||t.created_at,s.timezone),
        participantName:profile.name,
        participantEmail:profile.email,
        teamName:team?.name??null,
        teamCode:team?code(team):null,
        teamAvatar:team?.avatar??null,
        messages:msgs,
      };
    });
  body=<ParticipantSupportCenter tickets={ticketItems}/>;
  break;
}
}
}
else if(role==='attendance')switch(section){
case 'teams':body=teamList;break;
case 'attendance': {
  const checkedInEntries=(attendanceRecords||[])
    .slice()
    .sort((a:Row,b:Row)=>Date.parse(b.checked_in_at)-Date.parse(a.checked_in_at));
  body=<div className="stack">
    <AttendanceScanner timezone={s.timezone}/>
    <RecordsTable label="Checked-in teams"
      columns={['Team name','Registration ID','Participants','Participation','Checked in at','Marked by','Actions']}
      href={moduleHref} search={{value:searchValue,placeholder:'Search checked-in teams…'}}
      emptyMessage="No teams checked in yet."
      records={checkedInEntries.flatMap((entry:Row)=>{
        const t=teams.find(item=>item.id===entry.team_id);
        if(!t) return [];
        const roster=members.filter(m=>m.team_id===t.id);
        const participantNames=roster.map(m=>m.name).join(', ')||'—';
        const marker=profileName(entry.marked_by);
        return [{
          id:t.id,
          searchText:[t.name,code(t),t.kind,participantNames,marker].join(' '),
          cells:[
            teamCell(t),code(t),participantNames,statusText(t.kind),
            shown(entry.checked_in_at,s.timezone),marker,
            <RecordDialog key={t.id} title={t.name+' team profile'}>{teamDetail(t)}</RecordDialog>,
          ],
        }];
      })}
    />
  </div>;
  break;
}
}
else {
const submittedCountByRoundTeam=new Map<string,number>();
if(needsJudgeEvalCounts&&rounds.length){
  if(!judgeEvalCountsLookup.error&&Array.isArray(judgeEvalCountsLookup.data)){
    for(const item of judgeEvalCountsLookup.data as {round_id:string;team_id:string;submitted_count:number|string}[]){
      submittedCountByRoundTeam.set(`${item.round_id}:${item.team_id}`,Number(item.submitted_count||0));
    }
  }else{
    const service=adminClient();
    const roundIds=rounds.map(r=>r.id);
    const {data:allSubmitted}=await service.from('evaluations').select('round_id,team_id').eq('submitted',true).in('round_id',roundIds);
    for(const row of (allSubmitted||[]) as {round_id:string;team_id:string}[]){
      const key=`${row.round_id}:${row.team_id}`;
      submittedCountByRoundTeam.set(key,(submittedCountByRoundTeam.get(key)??0)+1);
    }
  }
}
switch(section){case 'dashboard':{
  const pendingCount=eligible.filter(entry=>{
    const round=rounds.find(r=>r.id===entry.round_id);
    if(!round) return false;
    const mine=evaluations.find(e=>e.round_id===entry.round_id&&e.team_id===entry.team_id);
    if(mine?.submitted) return false;
    const totalSubmitted=submittedCountByRoundTeam.get(`${entry.round_id}:${entry.team_id}`)??0;
    return !isJudgeLimitReached({judgeLimit:round.judge_limit,otherSubmittedCount:totalSubmitted,judgeAlreadySubmitted:false});
  }).length;
  body=<><Metrics items={[["Assigned rounds",rounds.length],['Assigned teams',teams.length],['Completed evaluations',evaluations.filter(e=>e.submitted).length],['Pending evaluations',pendingCount]]}/><Link className="btn" href="/judge/evaluations">Open evaluations</Link></>;
  break;
}
case 'rounds':body=<div className="grid">{rounds.map(r=><section className="card stack" key={r.id}><h2>{r.name}</h2><p>{r.instructions}</p><p>{r.max_marks} marks{r.judge_limit?` · Max ${r.judge_limit} ${Number(r.judge_limit)===1?'judge':'judges'} per team`:''} · {shown(r.deadline,s.timezone)}</p>{statusText(r.evaluation_open?'evaluating':'closed')}<Link className="btn secondary" href={'/judge/evaluations?round='+r.id}>View evaluation</Link></section>)}{!rounds.length&&empty('No rounds assigned.')}</div>;break;
case 'teams':body=teamList;break;
case 'submissions':case 'evaluations': {
  const assessing=section==='evaluations';
  const records=eligible.flatMap(entry=>{
    const round=rounds.find(r=>r.id===entry.round_id);
    if(!round||(assessing&&evaluationScope!=='overall'&&round.id!==evaluationScope)) return [];
    const sub=submissions.find(item=>item.round_id===round.id&&item.team_id===entry.team_id);
    const evaluation=evaluations.find(item=>item.round_id===round.id&&item.team_id===entry.team_id);
    const name=teamName(entry.team_id);
    const judgeSubmitted=Boolean(evaluation?.submitted);
    const totalSubmitted=submittedCountByRoundTeam.get(`${round.id}:${entry.team_id}`)??(judgeSubmitted?1:0);
    const otherSubmittedCount=Math.max(0,totalSubmitted-(judgeSubmitted?1:0));
    const judgeLimit=round.judge_limit?Number(round.judge_limit):null;
    const limitReached=isJudgeLimitReached({judgeLimit,otherSubmittedCount,judgeAlreadySubmitted:judgeSubmitted});
    const canEvaluate=Boolean(sub&&round.evaluation_open&&!round.completed&&!limitReached);
    const status=assessing
      ?(judgeSubmitted?'Evaluated':limitReached?'Already evaluated':sub?'Pending':'Awaiting submission')
      :(sub?.status||'Awaiting submission');
    const id=round.id+'-'+entry.team_id;
    return [{id,filterValue:round.id,searchText:[name,round.name,sub?.title,status].join(' '),
      cells:[name,round.name,sub?.title||'—',statusText(status),
        ...(assessing?[judgeSubmitted?evaluation.marks+' / '+round.max_marks:limitReached?'Limit reached':'—']:[]),
        <RecordDialog key={id} title={name+' · '+round.name} action={assessing&&canEvaluate?'Open evaluation':'View details'}>
          <section className="record-detail stack">
            <header><h2>{name}</h2><p>{round.name}{judgeLimit?` · Judge limit: ${judgeLimit} per team`:''}</p></header>
            {sub?submissionView(sub):<p>No final submission yet.</p>}
            {limitReached?(
              <div className="card attendance-gate-notice stack" role="status">
                <h3>Evaluation limit reached</h3>
                <p>This team has already been evaluated by the maximum number of judges ({totalSubmitted} / {judgeLimit}) for this round. Other judges cannot enter marks for this team.</p>
              </div>
            ):canEvaluate?(
              <JudgeEvaluation
                roundId={round.id}
                teamId={entry.team_id}
                maxMarks={Number(round.max_marks)}
                marks={evaluation?.marks}
                remarks={evaluation?.remarks}
                submitted={judgeSubmitted}
                progressNote={judgeLimit?`Evaluations submitted for this team: ${totalSubmitted} / ${judgeLimit}`:undefined}
              />
            ):sub&&<p className="muted">Evaluation is closed for this round.</p>}
            {judgeSubmitted&&<p className="muted">Saved marks: {evaluation.marks} / {round.max_marks}</p>}
          </section>
        </RecordDialog>]}];
  });
  body=<>{assessing&&evaluationTabs}<RecordsTable label={assessing?'Evaluations':'Submissions'}
    columns={['Team','Round','Project','Status',...(assessing?['Marks']:[]),'Actions']}
    href={moduleHref} search={{value:searchValue,placeholder:'Search by team, project or round…'}}
    filter={assessing?undefined:roundFilter}
    scope={assessing&&evaluationScope!=='overall'?{name:'round',value:evaluationScope}:undefined}
    emptyMessage="No teams assigned for this view." records={records}/></>;
  break;
}
case 'announcements':body=announcementsView;break;
case 'history':body=<Table headers={['Team','Round','Marks','Status','Remarks']} rows={evaluations.map(e=>[teamName(e.team_id),roundName(e.round_id),e.marks,statusText(e.submitted?'submitted':'draft'),e.remarks])}/>;break;
}
}
return <>{q.error&&q.add!=='1'&&!(role==='admin'&&section==='judges')&&<p className="error" role="alert">{q.error}</p>}{body}</>}
