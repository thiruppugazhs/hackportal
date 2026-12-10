'use server';
import { db,authorize,adminClient,roleHome,stampDailySession,clearDailySession } from '@/lib/supabase';
import { redirect } from 'next/navigation';
import { revalidatePath,revalidateTag } from 'next/cache';
import { after } from 'next/server';
import { z } from 'zod';
import { buildPublishedLeaderboard,calculate,leaderboardRoster,leaderboardSnapshot,parsePublishedLeaderboard } from '@/lib/ranking.mjs';
import {otpDigest,sendOtp} from '@/lib/email-otp';
import {emailConfigured} from '@/lib/transactional-email';
import {registrationFeePaise} from '@/lib/registration-payment';
import {recordActivity} from '@/lib/activity';
import {permanentlyRemovePortalRecords} from '@/lib/portal-removal';
import {validateRegistration,registrationError,registrationAvailability} from '@/lib/registration-validation.mjs';
import {validateMarks,evaluationError,parseJudgeLimit,isJudgeLimitReached} from '@/lib/evaluation-validation.mjs';
import {parseTicketInput} from '@/lib/ticket-token.mjs';
import {isValidTeamAvatar} from '@/lib/team-avatars.mjs';
import {validateFeedbackSubmission} from '@/lib/feedback.mjs';
import {isValidSupportStatus,validateAdminName,validateAvatarFile,validateNewSupportTicket,validateSupportReply} from '@/lib/support.mjs';
import {loadEventLibraryFolderDetail,type EventLibraryFolderDetail,type EventLibraryStatus} from '@/lib/event-library';
const str=(f:FormData,k:string)=>String(f.get(k)||'').trim();
const num=(f:FormData,k:string)=>Number(str(f,k));
const check=(f:FormData,k:string)=>f.get(k)==='on';
const date=(f:FormData,k:string)=>str(f,k)?new Date(str(f,k)+'+05:30').toISOString():null;
function fail(error:{message:string}|null){if(error)throw new Error(error.message);}
function runInBackground(task:()=>Promise<unknown>){
  try{
    after(async()=>{try{await task();}catch{}});
  }catch{
    void task().catch(()=>{});
  }
}
export async function login(f:FormData){await clearDailySession();const c=await db();const {data,error}=await c.auth.signInWithPassword({email:str(f,'email'),password:String(f.get('password')||'')});if(error)redirect('/login?error='+encodeURIComponent(error.message==='fetch failed'?'Unable to connect to Supabase. Check your internet connection and project settings.':error.message));const result=await c.from('profiles').select('role,active,must_change_password,email_verified').eq('id',data.user.id).single();if(result.error||!result.data?.active||(result.data.role==='participant'&&!result.data.email_verified)){await c.auth.signOut();await clearDailySession();redirect('/login?error='+encodeURIComponent(result.error?'Your account profile is unavailable. Ask the organizer to check the database setup.':'Your account is inactive or email verification is incomplete.'));}await stampDailySession();await recordActivity(data.user.id,'signed_in');redirect(result.data.role==='admin'&&result.data.must_change_password?'/reset-password':roleHome(result.data.role));}
export async function requestSignupOtp(f:FormData){const email=z.string().email().safeParse(str(f,'email').toLowerCase());if(!email.success)return {error:'Enter a valid email address'};return sendOtp(email.data,'signup',email.data);}
export async function signup(f:FormData){
  const parsed=z.object({name:z.string().min(2),email:z.string().email(),phone:z.string().min(7),password:z.string().min(8),otp:z.string().regex(/^\d{6}$/)}).safeParse(Object.fromEntries(f));
  if(!parsed.success)return {error:'Complete all fields and enter the six-digit verification code.'};
  const v=parsed.data;
  v.email=v.email.toLowerCase().trim();
  if(v.password!==String(f.get('confirm')||''))return {error:'Passwords do not match'};
  const service=adminClient();
  const verification=await service.rpc('consume_email_challenge',{e:v.email,p:'signup',t:v.email,d:otpDigest(v.email,'signup',v.email,v.otp)});
  if(verification.error||!verification.data)return {error:'Invalid or expired verification code. Request a new code if needed.'};
  const {data,error}=await service.auth.admin.createUser({email:v.email,password:v.password,email_confirm:true,user_metadata:{name:v.name,phone:v.phone}});
  if(error||!data.user)return {error:'Could not create account. If you already have an account, sign in instead.'};
  const result=await service.from('profiles').update({email_verified:true}).eq('id',data.user.id).eq('role','participant').select('id').single();
  if(result.error)return {error:'Account created but verification could not be recorded. Contact the organizer.'};
  await recordActivity(data.user.id,'account_created');
  await clearDailySession();
  const client=await db();
  const signedIn=await client.auth.signInWithPassword({email:v.email,password:v.password});
  if(!signedIn.error){
    await stampDailySession();
    await recordActivity(data.user.id,'signed_in');
    return {ok:true,redirectTo:'/participant/dashboard'};
  }
  return {ok:true,redirectTo:'/login?message=Account+created.+Sign+in+to+continue.'};
}
export async function logout(){
  const client=await db();
  const {data}=await client.auth.getClaims();
  const {error}=await client.auth.signOut();
  await clearDailySession();
  if(!error&&data?.claims?.sub) await recordActivity(data.claims.sub,'signed_out');
  redirect('/');
}
export async function markWelcomeSeen(){
  const {user}=await authorize();
  try{
    await adminClient().from('profiles').update({welcome_seen_at:new Date().toISOString()}).eq('id',user.id).is('welcome_seen_at',null);
  }catch{
    /* Ignore if migration 022 has not been applied yet; client localStorage also records dismissal. */
  }
  return {ok:true};
}
export async function reset(f:FormData){const c=await db();const {error}=await c.auth.resetPasswordForEmail(str(f,'email'),{redirectTo:process.env.NEXT_PUBLIC_SITE_URL+'/auth/callback?next=/reset-password'});if(error)throw new Error(error.message);redirect('/forgot-password?message=Check+your+email');}
export async function password(f:FormData){const {client,user}=await authorize();const p=z.string().min(8).parse(str(f,'password'));fail((await client.auth.updateUser({password:p})).error);if(process.env.SUPABASE_SERVICE_ROLE_KEY)fail((await adminClient().from('profiles').update({must_change_password:false}).eq('id',user.id)).error);await recordActivity(user.id,'password_changed');redirect('/');}
export async function register(f:FormData){
  const {client,user}=await authorize('participant');
  const fee=registrationFeePaise();
  if(!fee||!process.env.RAZORPAY_KEY_ID||!process.env.RAZORPAY_KEY_SECRET||!process.env.RAZORPAY_WEBHOOK_SECRET||!emailConfigured()){
    return {ok:false as const,error:'Registration payments are not configured yet. Contact the organizer.',fields:{}};
  }
  let members:unknown;
  try{members=JSON.parse(str(f,'members'));}
  catch{return {ok:false as const,error:'Invalid registration details. Please try again.',fields:{}};}
  const parsed=validateRegistration({name:str(f,'name'),kind:str(f,'kind'),avatar:str(f,'avatar')||undefined,members});
  if(!parsed.ok)return parsed;
  const {data,error}=await adminClient().rpc('start_paid_registration',{
    participant_id:user.id,
    team_name:parsed.data.name,
    participation:parsed.data.kind,
    members:parsed.data.members,
    team_avatar:parsed.data.avatar,
    fee_paise:fee,
  });
  if(error?.message==='Registration closed'){
    const {data:settings}=await client.from('event_settings')
      .select('registration_open,registration_start,registration_end,individual_allowed,team_allowed')
      .eq('id',true).maybeSingle();
    const availability=registrationAvailability(settings);
    if(!availability.open)return {ok:false as const,error:availability.message,fields:{}};
  }
  if(error||!data)return {ok:false as const,error:registrationError(error),fields:{}};
  revalidatePath('/participant/register');
  return {ok:true as const};
}

export async function updateTeamAvatar(avatarId:string):Promise<{ok:true}|{ok:false;error:string}>{
  const {client,user}=await authorize('participant');
  if(!isValidTeamAvatar(avatarId)) return {ok:false,error:'Choose one of the 20 available team avatars.'};
  const res=await client.rpc('update_team_avatar',{new_avatar:avatarId});
  if(res.error){
    if(['PGRST202','42883','42703'].includes(res.error.code||'')){
      return {ok:false,error:'Team avatar migration (012_team_avatars.sql) has not been applied yet.'};
    }
    return {ok:false,error:'Could not update team avatar. Please try again.'};
  }
  await recordActivity(user.id,'team_avatar_updated',{id:String(res.data||''),target:avatarId});
  runInBackground(async()=>{
    const service=adminClient();
    await syncPublishedLeaderboards(service as unknown as Awaited<ReturnType<typeof db>>);
  });
  for(const path of [
    '/participant/team','/participant/dashboard','/participant/profile','/participant/leaderboard',
    '/admin/teams','/admin/leaderboard','/admin/attendance','/attendance/teams','/attendance/attendance','/judge/teams',
  ]) revalidatePath(path);
  return {ok:true};
}
export async function requestSelectionOtp(f:FormData){const {client,user,profile}=await authorize('participant');const p=z.string().uuid().safeParse(str(f,'id'));if(!p.success)return {error:'Invalid problem statement'};const [s,t,problem,selected]=await Promise.all([client.from('event_settings').select('selection_open,allow_change').single(),client.from('teams').select('id').eq('owner',user.id).eq('status','approved').maybeSingle(),client.from('problem_statements').select('id,capacity').eq('id',p.data).eq('published',true).maybeSingle(),client.from('problem_selections').select('problem_id').maybeSingle()]);if(!s.data?.selection_open||!t.data||!problem.data)return {error:'Problem selection is unavailable'};const attendance=await client.from('team_attendance').select('team_id').eq('team_id',t.data.id).maybeSingle();if(attendance.error||!attendance.data)return {error:'Attendance check-in at the reception desk is required before selecting a problem statement.'};if(selected.data&&(selected.data.problem_id===p.data||!s.data.allow_change))return {error:'A problem has already been selected'};const counts=await client.rpc('problem_counts');if(counts.error||Number(counts.data?.find((x:{problem_id:string;selected:number})=>x.problem_id===p.data)?.selected||0)>=problem.data.capacity)return {error:'Problem is full or unavailable'};const sent=await sendOtp(profile.email.toLowerCase(),'selection',user.id+':'+p.data);if(sent.ok)await recordActivity(user.id,'problem_selection_code_requested',{id:p.data});return sent;}
export async function choose(f:FormData){const {user,profile}=await authorize('participant');const p=z.string().uuid().safeParse(str(f,'id'));const code=str(f,'otp');if(!p.success||!/^\d{6}$/.test(code))return {error:'Enter a valid six-digit code'};const email=profile.email.toLowerCase();const {data,error}=await adminClient().rpc('select_problem_verified',{u:user.id,p:p.data,d:otpDigest(email,'selection',user.id+':'+p.data,code)});if(error||data!=='ok')return {error:error?'Could not verify selection. Contact the organizer.':String(data)};await recordActivity(user.id,'problem_selected',{id:p.data});revalidatePath('/participant/dashboard');revalidatePath('/participant/problem-statements');return {ok:true};}
export async function evaluate(f:FormData){
  const {client,user}=await authorize('judge');
  const ids=z.object({round:z.string().uuid(),team:z.string().uuid(),mode:z.enum(['draft','submit'])}).safeParse({round:str(f,'round_id'),team:str(f,'team_id'),mode:str(f,'mode')});
  if(!ids.success)return {ok:false as const,error:'Select a valid assigned round and team.'};
  const {round,team,mode}=ids.data;
  const service=adminClient();
  const [roundResult,existing,others]=await Promise.all([
    client.from('rounds').select('max_marks,evaluation_open,completed,judge_limit').eq('id',round).maybeSingle(),
    client.from('evaluations').select('submitted').eq('round_id',round).eq('team_id',team).eq('judge_id',user.id).maybeSingle(),
    service.from('evaluations').select('id',{count:'exact',head:true}).eq('round_id',round).eq('team_id',team).eq('submitted',true).neq('judge_id',user.id),
  ]);
  let roundRow:{max_marks:number|string;evaluation_open:boolean;completed:boolean;judge_limit?:number|null}|null=roundResult.data;
  if(roundResult.error&&['42703','PGRST204'].includes(roundResult.error.code||'')){
    const fallback=await client.from('rounds').select('max_marks,evaluation_open,completed').eq('id',round).maybeSingle();
    if(fallback.error)return {ok:false as const,error:'Evaluation is closed or unavailable for this round.'};
    roundRow=fallback.data;
  }else if(roundResult.error){
    return {ok:false as const,error:'Evaluation is closed or unavailable for this round.'};
  }
  if(!roundRow?.evaluation_open||roundRow.completed)return {ok:false as const,error:'Evaluation is closed or unavailable for this round.'};
  if(existing.error)return {ok:false as const,error:'Unable to load the existing evaluation.'};
  if(existing.data?.submitted&&mode==='draft')return {ok:false as const,error:'This evaluation is already submitted. Use Update evaluation to change marks.'};
  const marks=validateMarks(str(f,'marks'),Number(roundRow.max_marks));
  if(!marks.ok)return marks;
  if(roundRow.judge_limit&&!existing.data?.submitted&&!others.error&&isJudgeLimitReached({
    judgeLimit:roundRow.judge_limit,
    otherSubmittedCount:others.count??0,
    judgeAlreadySubmitted:Boolean(existing.data?.submitted),
  })){
    return {ok:false as const,error:'This team has already been evaluated by the maximum number of judges for this round.'};
  }
  const result=await client.rpc('save_evaluation',{r:round,t:team,m:marks.marks,feedback:str(f,'remarks'),final:mode==='submit'});
  if(result.error)return {ok:false as const,error:evaluationError(result.error)};
  for(const path of ['/judge/submissions','/judge/evaluations','/judge/history','/judge/dashboard','/admin/evaluations','/admin/leaderboard','/admin/feedbacks','/admin/dashboard'])revalidatePath(path);
  return {ok:true as const,message:mode==='submit'?'Evaluation submitted. Marks have been saved to the admin leaderboard.':'Draft saved. Submit the evaluation to include marks in the leaderboard.'};
}
export async function saveAdmin(f:FormData){const {client,user}=await authorize('admin');const action=str(f,'action');const id=str(f,'id');const section=({problem:'problem-statements',problem_publication:'problem-statements',problem_publish_all:'problem-statements',problem_unpublish_all:'problem-statements',problem_selection_gate:'problem-statements',round:'rounds',round_judge_limit:'rounds',registration:'teams',assignment:'rounds',eligibility:'rounds',remove_assignment:'rounds',remove_eligibility:'rounds',judge:'judges',judge_status:'judges',attendance_marker:'attendance',override:'leaderboard',publish:'leaderboard',unpublish:'leaderboard',announcement:'announcements',settings:'settings',countdown:'settings'} as Record<string,string>)[action]||'dashboard';let result:{error:{message:string;code?:string}|null}={error:null};let createdRecordId:string|undefined;const addingRecord=!id&&(action==='problem'||action==='round'||action==='attendance_marker');try{switch(action){
case 'problem':{const value={title:str(f,'title'),category:str(f,'category'),description:str(f,'description'),outcomes:str(f,'outcomes'),reference_url:str(f,'reference_url'),capacity:z.number().int().positive().parse(num(f,'capacity'))};if(id){result=await client.from('problem_statements').update(value).eq('id',id);}
else{
  const created=await client.from('problem_statements').insert(value).select('id').single();
  result=created;
  createdRecordId=created.data?.id;
}break;}
case 'problem_publish_all':
  result=await client.from('problem_statements').update({published:true}).or('published.eq.false,published.is.null');
  break;
case 'problem_unpublish_all':
  result=await client.from('problem_statements').update({published:false}).eq('published',true);
  break;
case 'problem_publication':result=await client.from('problem_statements').update({published:str(f,'published')==='true'}).eq('id',z.string().uuid().parse(id));break;
case 'problem_selection_gate':result=await client.from('event_settings').update({selection_open:str(f,'enabled')==='true'}).eq('id',true);break;
case 'round':{
  const parsedLimit=parseJudgeLimit(f.get('judge_limit'));
  if(!parsedLimit.ok) throw new Error(parsedLimit.error);
  const baseValue={name:str(f,'name'),position:num(f,'position'),instructions:str(f,'instructions'),starts_at:date(f,'starts_at'),deadline:date(f,'deadline'),max_marks:num(f,'max_marks'),formats:str(f,'formats').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean),max_mb:num(f,'max_mb'),max_files:num(f,'max_files')};
  const value={...baseValue,judge_limit:parsedLimit.judgeLimit};
  if(id){
    result=await client.from('rounds').update(value).eq('id',id);
    if(result.error&&['42703','PGRST204'].includes(result.error.code||'')){
      if(parsedLimit.judgeLimit!==null) throw new Error('Run migration 013_round_judge_limit.sql in Supabase before setting a judge limit.');
      result=await client.from('rounds').update(baseValue).eq('id',id);
    }
  }else{
    const created=await client.from('rounds').insert(value).select('id').single();
    if(created.error&&['42703','PGRST204'].includes(created.error.code||'')){
      if(parsedLimit.judgeLimit!==null) throw new Error('Run migration 013_round_judge_limit.sql in Supabase before setting a judge limit.');
      const fallback=await client.from('rounds').insert(baseValue).select('id').single();
      result=fallback;
      createdRecordId=fallback.data?.id;
    }else{
      result=created;
      createdRecordId=created.data?.id;
    }
  }
  break;
}
case 'round_judge_limit':{
  const parsedLimit=parseJudgeLimit(f.get('judge_limit'));
  if(!parsedLimit.ok) throw new Error(parsedLimit.error);
  const roundId=z.string().uuid('Select a valid round.').parse(id);
  result=await client.from('rounds').update({judge_limit:parsedLimit.judgeLimit}).eq('id',roundId);
  if(result.error&&['42703','PGRST204'].includes(result.error.code||'')){
    throw new Error('Run migration 013_round_judge_limit.sql in Supabase before setting a judge limit.');
  }
  break;
}
case 'registration': {
  const status=z.enum(['pending','approved','rejected','cancelled']).parse(str(f,'status'));
  const teamId=z.string().uuid().parse(id);
  const {data:current,error}=await client.from('teams').select('status').eq('id',teamId).single();
  fail(error);
  if(!current)throw new Error('Registration not found.');
  if(current.status==='awaiting_payment'||(status!==current.status&&!['rejected','cancelled'].includes(status))){
    throw new Error('Registrations are confirmed automatically by payment.');
  }
  const changes={status,...(f.has('name')?{name:str(f,'name')}:{})};
  const update=await client.from('teams').update(changes).eq('id',teamId).eq('status',current.status).select('id').maybeSingle();
  if(!update.error&&!update.data)throw new Error('This registration changed. Please review it and try again.');
  result=update;
  break;
}
case 'assignment':result=await client.from('judge_assignments').upsert({round_id:str(f,'round_id'),judge_id:str(f,'judge_id')});break;
case 'eligibility':{const team=str(f,'team_id');const {data}=await client.from('teams').select('id').eq('status','approved');const ids=team==='all'?(data||[]).map(t=>t.id):[team];if(ids.length)result=await client.from('round_teams').upsert(ids.map(team_id=>({round_id:str(f,'round_id'),team_id})));break;}
case 'remove_assignment':{
  const roundId=z.string().uuid('Select a valid round.').parse(str(f,'round_id'));
  const judgeId=z.string().uuid('Select a valid judge.').parse(str(f,'judge_id'));
  const clearedEvals=await client.from('evaluations').delete().eq('round_id',roundId).eq('judge_id',judgeId);
  if(clearedEvals.error){result=clearedEvals;break;}
  result=await client.from('judge_assignments').delete().eq('round_id',roundId).eq('judge_id',judgeId);
  break;
}
case 'remove_eligibility':{
  const roundId=z.string().uuid('Select a valid round.').parse(str(f,'round_id'));
  const teamId=z.string().uuid('Select a valid team.').parse(str(f,'team_id'));
  const clearedEvals=await client.from('evaluations').delete().eq('round_id',roundId).eq('team_id',teamId);
  if(clearedEvals.error){result=clearedEvals;break;}
  result=await client.from('round_teams').delete().eq('round_id',roundId).eq('team_id',teamId);
  break;
}
case 'judge':{const email=z.string().email().parse(str(f,'email'));const service=adminClient();const {data,error}=await service.auth.admin.createUser({email,password:z.string().min(8).parse(str(f,'password')),email_confirm:true,user_metadata:{name:str(f,'name'),phone:str(f,'phone')}});if(error?.code==='email_exists'||error?.code==='user_already_exists')throw new Error('This email already belongs to an account. Use a different email or manage the existing judge.');fail(error);if(!data.user)throw new Error('Judge not created');createdRecordId=data.user.id;result=await service.from('profiles').update({role:'judge',designation:str(f,'designation'),organization:str(f,'organization'),must_change_password:false}).eq('id',data.user.id);break;}
case 'attendance_marker':{const email=z.string().email().parse(str(f,'email'));const service=adminClient();const {data,error}=await service.auth.admin.createUser({email,password:z.string().min(8).parse(str(f,'password')),email_confirm:true,user_metadata:{name:str(f,'name'),phone:str(f,'phone')}});if(error?.code==='email_exists'||error?.code==='user_already_exists')throw new Error('This email already belongs to an account. Use a different email or manage the existing attendance marker.');fail(error);if(!data.user)throw new Error('Attendance marker not created');createdRecordId=data.user.id;result=await service.from('profiles').update({role:'attendance',must_change_password:false}).eq('id',data.user.id);break;}
case 'judge_status':result=await client.from('profiles').update({active:check(f,'active')}).eq('id',id).eq('role','judge');break;
case 'override':{const reason=str(f,'reason');if(reason.length<3)throw new Error('Enter a reason for the score adjustment (at least 3 characters).');const round=z.string().uuid('Select a round.').parse(str(f,'round_id'));const team=z.string().uuid('Select a team.').parse(str(f,'team_id'));const {data:r,error:roundError}=await client.from('rounds').select('max_marks').eq('id',round).single();if(roundError||!r)throw new Error('Select a valid round.');const rawMarks=str(f,'marks');const marks=Number(rawMarks);if(!rawMarks||!Number.isFinite(marks)||marks<0||marks>Number(r.max_marks))throw new Error('Enter a valid score between 0 and '+r.max_marks+'.');result=await client.from('score_overrides').upsert({round_id:round,team_id:team,marks,reason,modified_by:user.id,updated_at:new Date().toISOString()});break;}
case 'publish': {
  const scope=str(f,'scope')||'overall';
  const {rows,rounds}=await leaderboard(client,scope,scope==='overall');
  const entries=leaderboardSnapshot(rows,rounds,scope);
  result=await client.from('leaderboard_publications').upsert(
    {scope,entries,published:true,published_at:new Date().toISOString()},
    {onConflict:'scope'}
  );
  break;
}
case 'unpublish':result=await client.from('leaderboard_publications').update({published:false}).eq('scope',str(f,'scope')||'overall');break;
case 'announcement': {
  const value={
    title:str(f,'title'),message:str(f,'message'),
    priority:str(f,'priority'),audience:str(f,'audience'),
  };
  if(id){
    const published=str(f,'publish_draft')==='true'?{published:true}:{};
    result=await client.from('announcements').update({...value,...published}).eq('id',id);
  }else{
    result=await client.from('announcements').insert({...value,published:true});
  }
  break;
}
case 'countdown':{
 const endsAt=date(f,'countdown_ends_at');
 const changes=endsAt===null?{countdown_ends_at:null,countdown_published:false}:{countdown_ends_at:endsAt};
 result=await client.from('event_settings').update(changes).eq('id',true).select('id').single();
 break;
}
case 'settings':{const value:Record<string,string|number|boolean|null>={};for(const key of ['name','tagline','description','venue','email','timezone','rules','prizes','sponsors','timeline','faq'])value[key]=str(f,key);for(const key of ['registration_start','registration_end','event_date'])value[key]=date(f,key);value.min_team=num(f,'min_team');value.max_team=num(f,'max_team');if(String(value.name||'').trim().length<2)throw new Error('Enter an event name (at least 2 characters).');const created=await adminClient().rpc('create_library_event',{new_settings:value});if(created.error){if(['PGRST202','42883','42P01'].includes(created.error.code||'')){result=await client.from('event_settings').update(value).eq('id',true);}else{result={error:created.error};}}else{createdRecordId=String(created.data||'');result={error:null};}break;}
case 'delete':{const table=z.enum(['problem_statements','rounds','announcements']).parse(str(f,'table'));result=await client.from(table).delete().eq('id',id);break;}
default:throw new Error('Unknown action');}fail(result.error);await recordActivity(user.id,action,{id:createdRecordId||id||str(f,'round_id')||str(f,'team_id'),target:str(f,'title')||str(f,'name')||str(f,'scope')||undefined,status:action==='registration'?str(f,'status'):undefined});if(action==='round'||action==='round_judge_limit'||action==='assignment'||action==='remove_assignment'||action==='remove_eligibility'){runInBackground(async()=>{await syncPublishedLeaderboards(adminClient() as unknown as Awaited<ReturnType<typeof db>>);});}}catch(e){const message=e instanceof z.ZodError?(e.issues[0]?.message||'Please check the entered details.'):e instanceof Error?e.message:'Unable to save changes. Please try again.';redirect('/admin/'+section+'?error='+encodeURIComponent(message.slice(0,240))+(addingRecord?'&add=1':''));}revalidatePath('/admin/'+section);if(section==='rounds'){for(const p of ['/admin/evaluations','/admin/leaderboard','/participant/leaderboard','/judge/rounds','/judge/evaluations','/judge/submissions','/judge/dashboard'])revalidatePath(p);}if(section==='leaderboard')revalidatePath('/participant/leaderboard');if(section==='problem-statements'){revalidatePath('/participant/dashboard');revalidatePath('/participant/problem-statements');}if(action==='registration'){revalidatePath('/admin/teams');revalidatePath('/admin/registrations');revalidatePath('/participant/register');revalidatePath('/participant/team');revalidatePath('/participant/dashboard');}if(action==='settings'){revalidateTag('public-event-settings');revalidatePath('/');revalidatePath('/admin','layout');revalidatePath('/admin/event-library');revalidatePath('/participant','layout');revalidatePath('/judge','layout');revalidatePath('/attendance','layout');}revalidatePath('/admin/dashboard');
if(action==='settings'&&createdRecordId)redirect('/admin/event-library?created='+createdRecordId);if(createdRecordId)redirect('/admin/'+section+'?added='+createdRecordId);if(action==='override')redirect('/admin/leaderboard');}

const roundSwitch=z.enum(['published','submissions_open','evaluation_open','completed']);
const settingsSwitch=z.enum(['registration_open','individual_allowed','team_allowed','allow_edit','selection_open','allow_change','countdown_published']);

export async function saveAdminToggle(group:string,id:string|undefined,field:string,enabled:boolean){
  const {client,user}=await authorize('admin');
  const value=z.boolean().parse(enabled);
  let section:string;
  let result:{error:{message:string}|null};
  switch(group){
    case 'round': {
      section='rounds';
      const key=roundSwitch.parse(field);
      result=await client.from('rounds').update({[key]:value}).eq('id',z.string().uuid().parse(id)).select('id').single();
      break;
    }
    case 'settings': {
      section='settings';
      const key=settingsSwitch.parse(field);
      const update=client.from('event_settings').update({[key]:value}).eq('id',true);
      if(key==='countdown_published'&&value){
        const published=await update.not('countdown_ends_at','is',null).select('id').maybeSingle();
        if(!published.error&&!published.data)return {error:'Save a countdown end time before publishing.'};
        result=published;
      }else{
        result=await update.select('id').single();
      }
      break;
    }
    case 'judge': {
      section='judges';
      z.literal('active').parse(field);
      result=await client.from('profiles').update({active:value}).eq('id',z.string().uuid().parse(id)).eq('role','judge').select('id').single();
      break;
    }
    case 'attendance_marker': {
      section='attendance';
      z.literal('active').parse(field);
      result=await client.from('profiles').update({active:value}).eq('id',z.string().uuid().parse(id)).eq('role','attendance').select('id').single();
      break;
    }
    default:return {error:'Unsupported switch.'};
  }

  if(result.error) return {error:result.error.message.slice(0,200)};
  await recordActivity(user.id,group+'_switch',{id,field,enabled:value});
  revalidatePath('/admin/'+section);
  revalidatePath('/admin/dashboard');
  if(group==='settings'){
    revalidateTag('public-event-settings');
    revalidatePath('/');
  }
  return {error:null};
}
const deleteRecordKind=z.enum(['team','problem','judge','attendance_marker','round','announcement']);

async function changeParticipantAccount(id:string,operation:'ban'|'unban'|'delete'){
  const service=adminClient();
  const target=await service.from('profiles').select('account_deleted_at,account_removal_pending').eq('id',id).eq('role','participant').maybeSingle();
  if(target.error){
    console.error('Could not read participant account status',target.error.code);
    return {error:'Account management is unavailable. Check that the database migration has been applied.'};
  }
  if(!target.data) return {error:'Participant account not found.'};
  if(target.data.account_removal_pending) return {error:'Permanent removal is in progress. Retry removal from Users.'};
  if(target.data.account_deleted_at) return {error:operation==='delete'?null:'This account has already been deleted.'};

  const result=operation==='delete'
    ?await service.auth.admin.deleteUser(id,true)
    :await service.auth.admin.updateUserById(id,{ban_duration:operation==='ban'?'876000h':'none'});
  if(result.error){
    console.error('Could not change participant account',operation,result.error.code);
    return {error:'Could not update the participant account. Please try again.'};
  }
  revalidatePath('/admin/users');
  revalidatePath('/admin/dashboard');
  return {error:null};
}

export async function manageParticipantAccount(idInput:string,operationInput:string){
  const {user}=await authorize('admin');
  const id=z.string().uuid().safeParse(idInput);
  const operation=z.enum(['ban','unban','delete']).safeParse(operationInput);
  if(!id.success||!operation.success) return {error:'Invalid participant account action.'};
  if(operation.data==='delete') return removeFromAdmin(id.data,true);
  const result=await changeParticipantAccount(id.data,operation.data);
  if(!result.error){
    await recordActivity(user.id,'participant_account_'+operation.data,{id:id.data,kind:'participant'});
  }
  return result;
}

export async function deleteMyParticipantAccount(){
  const {client,user}=await authorize('participant');
  const result=await changeParticipantAccount(user.id,'delete');
  if(result.error) return result;
  await recordActivity(user.id,'participant_account_delete',{id:user.id,kind:'participant'});
  await client.auth.signOut({scope:'local'});
  return result;
}

async function removeFromAdmin(id:string,deleteAccount:boolean){
  try{
    await permanentlyRemovePortalRecords(id,deleteAccount);
  }catch(error){
    console.error('Permanent portal removal failed',error);
    revalidatePath('/admin/users');
    revalidatePath('/admin/registrations');
    revalidatePath('/admin/teams');
    return {error:'Removal could not finish. Please retry.'};
  }
  if(deleteAccount)revalidatePath('/admin/users');
  revalidatePath('/admin/registrations');
  revalidatePath('/admin/teams');
  revalidatePath('/admin/dashboard');
  revalidatePath('/admin/leaderboard');
  revalidatePath('/participant','layout');
  return {error:null};
}

const deleteTargets={
  problem:{table:'problem_statements',section:'problem-statements',blocked:'Teams have already selected this problem statement. Their selections are still in place.'},
  judge:{table:'profiles',section:'judges',blocked:'This judge has linked activity that must be retained. Switch the judge to Inactive instead.'},
  attendance_marker:{table:'profiles',section:'attendance',blocked:'Could not delete this attendance marker. Switch the account to Inactive instead.'},
  round:{table:'rounds',section:'rounds',blocked:'This round has submissions or scores and cannot be deleted.'},
  announcement:{table:'announcements',section:'announcements',blocked:'This announcement is still linked to another record.'},
};

export async function deleteAdminRecord(kindInput:string,idInput:string){
  const {client,user}=await authorize('admin');
  const kind=deleteRecordKind.safeParse(kindInput);
  const id=z.string().uuid().safeParse(idInput);
  if(!kind.success||!id.success) return {error:'Invalid record.'};
  if(kind.data==='team') return removeFromAdmin(id.data,false);
  const target=deleteTargets[kind.data];

  if(kind.data==='judge'){
    const [profile,evaluation]=await Promise.all([
      client.from('profiles').select('id').eq('id',id.data).eq('role','judge').maybeSingle(),
      client.from('evaluations').select('id').eq('judge_id',id.data).limit(1).maybeSingle(),
    ]);
    if(profile.error||evaluation.error) return {error:'Could not verify the judge account. Try again.'};
    if(!profile.data) return {error:'Judge account not found.'};
    if(evaluation.data) return {error:target.blocked};

    const result=await adminClient().auth.admin.deleteUser(id.data,false);
    if(result.error) return {error:'Could not delete the judge account. If it has linked activity, switch it to Inactive instead.'};
  }else if(kind.data==='attendance_marker'){
    const profile=await client.from('profiles').select('id').eq('id',id.data).eq('role','attendance').maybeSingle();
    if(profile.error) return {error:'Could not verify the attendance marker account. Try again.'};
    if(!profile.data) return {error:'Attendance marker account not found.'};
    const result=await adminClient().auth.admin.deleteUser(id.data,false);
    if(result.error) return {error:target.blocked};
  }else{
    if(kind.data==='round'){
      const publication=await client.from('leaderboard_publications').select('id').eq('scope',id.data).eq('published',true).maybeSingle();
      if(publication.error) return {error:'Could not verify round publication. Try again.'};
      if(publication.data) return {error:'Unpublish this round’s leaderboard before deleting the round.'};
    }

    const result=await client.from(target.table).delete().eq('id',id.data).select('id').maybeSingle();
    if(result.error?.code==='23503') return {error:target.blocked};
    if(result.error) return {error:'Could not delete this record. Try again.'};
    if(!result.data) return {error:'This record was already deleted or is unavailable.'};
  }

  await recordActivity(user.id,kind.data+'_deleted',{id:id.data,kind:kind.data});
  revalidatePath('/admin/'+target.section);
  revalidatePath('/admin/dashboard');
  return {error:null};
}

const leaderboardVisibilitySchema=z.object({
  mode:z.enum(['all','teams']).default('all'),
  teamIds:z.array(z.string().uuid()).default([]),
});

const leaderboardPublishConfigSchema=z.object({
  mode:z.enum(['all','custom']).default('all'),
  roundIds:z.array(z.string().uuid()).default([]),
  includeTotal:z.boolean().default(true),
  publishScoreboard:z.boolean().default(true),
  podiumEnabled:z.boolean().default(false),
  revealedPlaces:z.array(z.union([z.literal(1),z.literal(2),z.literal(3)])).default([]),
  podiumVisibility:leaderboardVisibilitySchema.default({mode:'all',teamIds:[]}),
  scoreboardVisibility:leaderboardVisibilitySchema.default({mode:'all',teamIds:[]}),
  label:z.string().max(120).nullable().optional(),
});

async function loadLeaderboardData(client:Awaited<ReturnType<typeof db>>){
  const requested=['teams','rounds','round_teams','judge_assignments','evaluations','score_overrides'];
  const snapshot=await client.rpc('workspace_snapshot',{requested,include_problem_counts:false});
  if(!snapshot.error&&snapshot.data?.tables){
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const t=snapshot.data.tables as Record<string,any[]>;
    return {
      teams:t.teams||[],
      rounds:t.rounds||[],
      eligible:t.round_teams||[],
      assignments:t.judge_assignments||[],
      evaluations:t.evaluations||[],
      overrides:t.score_overrides||[],
    };
  }
  const [teams,rounds,eligible,assignments,evaluations,overrides]=await Promise.all(requested.map(async table=>{
    const result=await client.from(table).select('*');
    fail(result.error);
    return result.data||[];
  }));
  return {teams,rounds,eligible,assignments,evaluations,overrides};
}

async function syncPublishedLeaderboards(client:Awaited<ReturnType<typeof db>>){
  const {data:pubs,error}=await client.from('leaderboard_publications').select('scope,entries').eq('published',true);
  if(error||!pubs?.length) return;
  const data=await loadLeaderboardData(client);
  await Promise.all(pubs.map(async pub=>{
    const scope=pub.scope;
    const payload=scope==='overall'
      ?buildPublishedLeaderboard(
        data.teams,data.rounds,data.eligible,data.assignments,data.evaluations,data.overrides,
        parsePublishedLeaderboard(pub.entries),
      )
      :leaderboardSnapshot(
        calculate(data.teams,data.rounds,data.eligible,data.assignments,data.evaluations,data.overrides,scope),
        data.rounds,
        scope,
      );
    await client.from('leaderboard_publications').upsert(
      {scope,entries:payload,published:true,published_at:new Date().toISOString()},
      {onConflict:'scope'}
    );
  }));
}

export async function toggleLeaderboardPublication(
  publish:boolean,
  config?:{
    mode?:'all'|'custom';
    roundIds?:string[];
    includeTotal?:boolean;
    publishScoreboard?:boolean;
    podiumEnabled?:boolean;
    revealedPlaces?:(1|2|3)[];
    podiumVisibility?:{mode:'all'|'teams';teamIds:string[]};
    scoreboardVisibility?:{mode:'all'|'teams';teamIds:string[]};
    label?:string|null;
  },
){
  const {client,user}=await authorize('admin');
  const parsedConfig=leaderboardPublishConfigSchema.safeParse({
    publishScoreboard:publish,
    podiumEnabled:false,
    revealedPlaces:[],
    podiumVisibility:{mode:'all',teamIds:[]},
    scoreboardVisibility:{mode:'all',teamIds:[]},
    ...(config??{}),
  });
  if(!parsedConfig.success) return {ok:false as const,error:'Select valid leaderboard display options.'};
  const cfg=parsedConfig.data;
  const podiumOn=Boolean(cfg.podiumEnabled||cfg.revealedPlaces.length>0);
  const effectiveCfg={
    ...cfg,
    podiumEnabled:podiumOn,
    revealedPlaces:podiumOn?cfg.revealedPlaces:[],
  };
  const anyPublished=Boolean(effectiveCfg.publishScoreboard||effectiveCfg.podiumEnabled);
  const data=await loadLeaderboardData(client);
  const payload=buildPublishedLeaderboard(
    data.teams,data.rounds,data.eligible,data.assignments,data.evaluations,data.overrides,
    effectiveCfg,
  );
  const now=new Date().toISOString();
  const result=await client.from('leaderboard_publications').upsert(
    {scope:'overall',entries:payload,published:anyPublished,published_at:now},
    {onConflict:'scope'}
  );
  if(result.error) return {ok:false as const,error:'Could not update leaderboard publication. Try again.'};
  runInBackground(async()=>{
    await adminClient().from('leaderboard_publications').update({published:false}).neq('scope','overall').eq('published',true);
  });
  await recordActivity(user.id,anyPublished?'publish':'unpublish',{target:payload.label||'overall'});
  revalidatePath('/admin/leaderboard');
  revalidatePath('/participant/leaderboard');
  revalidatePath('/admin/dashboard');
  return {
    ok:true as const,
    published:anyPublished,
    config:{
      mode:payload.mode,
      roundIds:payload.roundIds,
      includeTotal:payload.includeTotal,
      publishScoreboard:payload.publishScoreboard,
      podiumEnabled:payload.podiumEnabled,
      revealedPlaces:payload.revealedPlaces,
      podiumVisibility:payload.podiumVisibility,
      scoreboardVisibility:payload.scoreboardVisibility,
      label:payload.label,
    },
  };
}

const scoreUpdateSchema=z.object({
  teamId:z.string().uuid('Select a valid team.'),
  reason:z.string().max(300).optional(),
  updates:z.array(z.object({
    roundId:z.string().uuid('Select a valid round.'),
    marks:z.string().nullable(),
  })).min(1,'No score changes to save.'),
});

export async function saveTeamLeaderboardScores(input:{
  teamId:string;
  reason?:string;
  updates:{roundId:string;marks:string|null}[];
}){
  const {client,user}=await authorize('admin');
  const parsed=scoreUpdateSchema.safeParse(input);
  if(!parsed.success) return {ok:false as const,error:parsed.error.issues[0]?.message||'Invalid score details.'};
  const {teamId,updates}=parsed.data;
  const reason=(parsed.data.reason||'').trim()||'Admin score adjustment';

  const [teamResult,roundsResult]=await Promise.all([
    client.from('teams').select('id,name').eq('id',teamId).maybeSingle(),
    client.from('rounds').select('id,name,max_marks'),
  ]);
  if(teamResult.error||!teamResult.data) return {ok:false as const,error:'Team not found.'};
  if(roundsResult.error) return {ok:false as const,error:'Unable to load rounds.'};

  const roundById=new Map((roundsResult.data||[]).map(r=>[r.id,r]));
  const toUpsert:{round_id:string;team_id:string;marks:number;reason:string;modified_by:string;updated_at:string}[]=[];
  const toDelete:string[]=[];
  const now=new Date().toISOString();

  for(const item of updates){
    const round=roundById.get(item.roundId);
    if(!round) return {ok:false as const,error:'One of the selected rounds no longer exists.'};
    if(item.marks===null){
      toDelete.push(item.roundId);
      continue;
    }
    const checked=validateMarks(item.marks,Number(round.max_marks));
    if(!checked.ok) return {ok:false as const,error:`${round.name}: ${checked.error}`};
    toUpsert.push({
      round_id:item.roundId,team_id:teamId,marks:checked.marks,
      reason,modified_by:user.id,updated_at:now,
    });
  }

  const [upserted,deleted]=await Promise.all([
    toUpsert.length?client.from('score_overrides').upsert(toUpsert):Promise.resolve({error:null}),
    toDelete.length?client.from('score_overrides').delete().eq('team_id',teamId).in('round_id',toDelete):Promise.resolve({error:null}),
  ]);
  if(upserted.error) return {ok:false as const,error:'Could not save score changes. Try again.'};
  if(deleted.error) return {ok:false as const,error:'Could not reset score overrides. Try again.'};

  await recordActivity(user.id,'override',{id:teamId,target:teamResult.data.name});
  runInBackground(async()=>{
    await syncPublishedLeaderboards(adminClient() as unknown as Awaited<ReturnType<typeof db>>);
  });
  revalidatePath('/admin/leaderboard');
  revalidatePath('/participant/leaderboard');
  revalidatePath('/admin/dashboard');
  return {ok:true as const};
}

export async function leaderboard(client:Awaited<ReturnType<typeof db>>,scope='overall',includeUnranked=false,roundIds?:string[]){
  const {teams,rounds,eligible,assignments,evaluations,overrides}=await loadLeaderboardData(client);
  const filteredRounds=scope==='overall'&&roundIds?.length
    ?rounds.filter(round=>roundIds.includes(round.id))
    :rounds;
  const activeRounds=filteredRounds.length?filteredRounds:rounds;
  const rows=includeUnranked
    ?leaderboardRoster(teams,activeRounds,eligible,assignments,evaluations,overrides,scope)
    :calculate(teams,activeRounds,eligible,assignments,evaluations,overrides,scope);
  return {rounds:activeRounds,rows};
}

export type ScannedAttendanceTeam={
  id:string;
  code:string;
  name:string;
  avatar?:string|null;
  kind:string;
  status:string;
  createdAt:string;
  problemTitle:string|null;
  members:{id:string;name:string;email:string;phone:string;college:string;department:string;year:string;roll:string}[];
  checkedIn:boolean;
  checkedInAt:string|null;
  markedByName:string|null;
};

export async function lookupAttendanceTicket(rawCode:string):Promise<
  {ok:true;team:ScannedAttendanceTeam}|{ok:false;error:string}
>{
  const {client,profile}=await authorize();
  if(!['admin','attendance'].includes(profile.role)) return {ok:false,error:'Not authorized.'};
  let parsed:ReturnType<typeof parseTicketInput>;
  try{parsed=parseTicketInput(rawCode);}
  catch{return {ok:false,error:'Ticket verification is not configured on the server.'};}
  if(!parsed.ok) return {ok:false,error:parsed.error};

  const teamQuery=parsed.kind==='team_id'
    ?client.from('teams').select('*').eq('id',parsed.teamId).maybeSingle()
    :client.from('teams').select('*').eq('number',parsed.number).maybeSingle();
  const teamRes=await teamQuery;
  if(teamRes.error) return {ok:false,error:'Unable to look up registration. Try again.'};
  if(!teamRes.data) return {ok:false,error:'No team found for this ticket.'};
  const team=teamRes.data;

  const [membersRes,selectionRes,attendanceRes]=await Promise.all([
    client.from('team_members').select('id,name,email,phone,college,department,year,roll').eq('team_id',team.id),
    client.from('problem_selections').select('problem_id').eq('team_id',team.id).maybeSingle(),
    client.from('team_attendance').select('team_id,checked_in_at,marked_by').eq('team_id',team.id).maybeSingle(),
  ]);
  if(attendanceRes.error&&['42P01','PGRST205'].includes(attendanceRes.error.code||'')){
    return {ok:false,error:'Attendance database migration (011_attendance_and_tickets.sql) has not been applied yet.'};
  }

  let problemTitle:string|null=null;
  if(selectionRes.data?.problem_id){
    const probRes=await client.from('problem_statements').select('title').eq('id',selectionRes.data.problem_id).maybeSingle();
    problemTitle=probRes.data?.title??null;
  }

  let markedByName:string|null=null;
  if(attendanceRes.data?.marked_by){
    const markerRes=await client.from('profiles').select('name').eq('id',attendanceRes.data.marked_by).maybeSingle();
    markedByName=markerRes.data?.name??null;
  }

  return {
    ok:true,
    team:{
      id:team.id,
      code:'HACK-'+String(team.number).padStart(4,'0'),
      name:team.name,
      avatar:team.avatar??null,
      kind:team.kind,
      status:team.status,
      createdAt:team.created_at,
      problemTitle,
      members:membersRes.data||[],
      checkedIn:Boolean(attendanceRes.data),
      checkedInAt:attendanceRes.data?.checked_in_at??null,
      markedByName,
    },
  };
}

export async function markTeamAttendance(teamIdInput:string):Promise<
  {ok:true;alreadyCheckedIn:boolean;checkedInAt:string}|{ok:false;error:string}
>{
  const {client,profile,user}=await authorize();
  if(!['admin','attendance'].includes(profile.role)) return {ok:false,error:'Not authorized.'};
  const parsed=z.string().uuid().safeParse(teamIdInput);
  if(!parsed.success) return {ok:false,error:'Invalid team.'};
  const teamId=parsed.data;

  const teamRes=await client.from('teams').select('id,name,status').eq('id',teamId).maybeSingle();
  if(teamRes.error||!teamRes.data) return {ok:false,error:'Team not found.'};
  if(teamRes.data.status!=='approved') return {ok:false,error:'Only approved teams can be checked in.'};

  const existing=await client.from('team_attendance').select('checked_in_at').eq('team_id',teamId).maybeSingle();
  if(existing.error&&['42P01','PGRST205'].includes(existing.error.code||'')){
    return {ok:false,error:'Attendance database migration (011_attendance_and_tickets.sql) has not been applied yet.'};
  }
  if(existing.data){
    return {ok:true,alreadyCheckedIn:true,checkedInAt:existing.data.checked_in_at};
  }

  const now=new Date().toISOString();
  const inserted=await client.from('team_attendance').insert({team_id:teamId,marked_by:user.id,checked_in_at:now}).select('checked_in_at').single();
  if(inserted.error?.code==='23505'){
    const retry=await client.from('team_attendance').select('checked_in_at').eq('team_id',teamId).maybeSingle();
    return {ok:true,alreadyCheckedIn:true,checkedInAt:retry.data?.checked_in_at||now};
  }
  if(inserted.error) return {ok:false,error:'Could not mark attendance. Try again.'};

  await recordActivity(user.id,'attendance_checked_in',{id:teamId,target:teamRes.data.name});
  for(const path of [
    '/attendance/attendance','/attendance/teams','/admin/attendance','/admin/teams','/admin/dashboard',
    '/participant/dashboard','/participant/team','/participant/problem-statements','/participant/rounds','/participant/submissions',
  ]) revalidatePath(path);
  return {ok:true,alreadyCheckedIn:false,checkedInAt:inserted.data.checked_in_at};
}

export async function removeTeamAttendance(teamIdInput:string):Promise<{ok:true}|{ok:false;error:string}>{
  const {client,user}=await authorize('admin');
  const parsed=z.string().uuid().safeParse(teamIdInput);
  if(!parsed.success) return {ok:false,error:'Invalid team.'};
  const deleted=await client.from('team_attendance').delete().eq('team_id',parsed.data).select('team_id').maybeSingle();
  if(deleted.error) return {ok:false,error:'Could not remove attendance.'};
  await recordActivity(user.id,'attendance_removed',{id:parsed.data});
  for(const path of [
    '/attendance/attendance','/attendance/teams','/admin/attendance','/admin/teams',
    '/participant/dashboard','/participant/team','/participant/problem-statements','/participant/rounds','/participant/submissions',
  ]) revalidatePath(path);
  return {ok:true};
}

export type PendingRoundFeedback={
  roundId:string;
  roundName:string;
  roundPosition:number;
  teamId:string;
  teamName:string;
  evaluatedAt:string;
};

async function fetchPendingFeedbacksForClient(client:Awaited<ReturnType<typeof db>>):Promise<PendingRoundFeedback[]>{
  const res=await client.rpc('pending_team_feedbacks');
  if(res.error){
    if(['PGRST202','42883','42P01','PGRST205'].includes(res.error.code||'')) return [];
    return [];
  }
  return ((res.data||[]) as {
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

export async function getPendingTeamFeedbacks():Promise<PendingRoundFeedback[]>{
  const {client}=await authorize('participant');
  return fetchPendingFeedbacksForClient(client);
}

export async function submitRoundFeedback(input:{
  roundId:string;
  problem_rating:number;
  difficulty_level:string;
  judge_rating:number;
  hackathon_rating:number;
  platform_rating:number;
  comments?:string;
}):Promise<{ok:true;pending:PendingRoundFeedback[]}|{ok:false;error:string}>{
  const {client,user}=await authorize('participant');
  const validated=validateFeedbackSubmission(input);
  if(!validated.ok) return {ok:false,error:validated.error};
  const d=validated.data;

  const res=await client.rpc('submit_round_feedback',{
    p_round_id:d.roundId,
    p_problem_rating:d.problem_rating,
    p_difficulty_level:d.difficulty_level,
    p_judge_rating:d.judge_rating,
    p_hackathon_rating:d.hackathon_rating,
    p_platform_rating:d.platform_rating,
    p_comments:d.comments,
  });
  if(res.error){
    if(['PGRST202','42883','42P01'].includes(res.error.code||'')){
      return {ok:false,error:'Feedback database migration (014_round_feedbacks.sql) has not been applied yet.'};
    }
    return {ok:false,error:res.error.message||'Could not submit feedback. Please try again.'};
  }

  await recordActivity(user.id,'feedback_submitted',{id:d.roundId});
  for(const path of ['/admin/feedbacks','/admin/dashboard','/participant/dashboard']) revalidatePath(path);
  const pending=await fetchPendingFeedbacksForClient(client);
  return {ok:true,pending};
}

export async function createSupportTicket(input:{
  subject:string;
  category:string;
  message:string;
}):Promise<{ok:true;ticketId:string}|{ok:false;error:string}>{
  const {user}=await authorize('participant');
  const validated=validateNewSupportTicket(input);
  if(validated.error||!validated.data) return {ok:false,error:validated.error||'Invalid support request.'};
  const {subject,category,message}=validated.data;

  const service=adminClient();
  const teamRes=await service.from('teams').select('id').eq('owner',user.id).maybeSingle();
  const ticketRes=await service
    .from('support_tickets')
    .insert({
      participant_id:user.id,
      team_id:teamRes.data?.id??null,
      subject,
      category,
      status:'open',
    })
    .select('id')
    .single();

  if(ticketRes.error||!ticketRes.data){
    if(['42P01','PGRST205'].includes(ticketRes.error?.code||'')){
      return {ok:false,error:'Support module database migration (015_support_and_admin_profile.sql) has not been applied yet.'};
    }
    return {ok:false,error:ticketRes.error?.message||'Could not submit your support request. Please try again.'};
  }

  const msgRes=await service.from('support_messages').insert({
    ticket_id:ticketRes.data.id,
    sender_id:user.id,
    sender_role:'participant',
    body:message,
  });
  if(msgRes.error){
    await service.from('support_tickets').delete().eq('id',ticketRes.data.id);
    return {ok:false,error:msgRes.error.message||'Could not save your support message. Please try again.'};
  }

  await recordActivity(user.id,'support_ticket_created',{id:ticketRes.data.id,kind:category});
  revalidatePath('/participant/support');
  revalidatePath('/admin/support');
  return {ok:true,ticketId:ticketRes.data.id};
}

export async function replySupportTicket(input:{
  ticketId:string;
  message:string;
}):Promise<{ok:true}|{ok:false;error:string}>{
  const {user,profile}=await authorize();
  if(profile.role!=='participant'&&profile.role!=='admin'){
    return {ok:false,error:'Not authorized to reply to support requests.'};
  }
  const validated=validateSupportReply(input);
  if(validated.error||!validated.data) return {ok:false,error:validated.error||'Invalid reply.'};
  const {ticketId,message}=validated.data;

  const service=adminClient();
  const ticketRes=await service
    .from('support_tickets')
    .select('id,participant_id,status')
    .eq('id',ticketId)
    .maybeSingle();
  if(ticketRes.error){
    if(['42P01','PGRST205'].includes(ticketRes.error.code||'')){
      return {ok:false,error:'Support module database migration (015_support_and_admin_profile.sql) has not been applied yet.'};
    }
    return {ok:false,error:'Could not locate that support request.'};
  }
  if(!ticketRes.data) return {ok:false,error:'Support request not found.'};
  if(profile.role==='participant'&&ticketRes.data.participant_id!==user.id){
    return {ok:false,error:'You can only reply to your own support requests.'};
  }

  const msgRes=await service.from('support_messages').insert({
    ticket_id:ticketId,
    sender_id:user.id,
    sender_role:profile.role,
    body:message,
  });
  if(msgRes.error) return {ok:false,error:msgRes.error.message||'Could not send your reply.'};

  const nextStatus=profile.role==='admin'?'replied':'open';
  await service
    .from('support_tickets')
    .update({status:nextStatus,updated_at:new Date().toISOString()})
    .eq('id',ticketId);

  await recordActivity(user.id,'support_reply',{id:ticketId,kind:profile.role});
  revalidatePath('/participant/support');
  revalidatePath('/admin/support');
  return {ok:true};
}

export async function updateSupportTicketStatus(
  ticketId:string,
  status:string,
):Promise<{ok:true}|{ok:false;error:string}>{
  const {user}=await authorize('admin');
  const parsedId=z.string().uuid().safeParse(ticketId);
  if(!parsedId.success||!isValidSupportStatus(status)){
    return {ok:false,error:'Invalid support status update.'};
  }
  const service=adminClient();
  const res=await service
    .from('support_tickets')
    .update({status,updated_at:new Date().toISOString()})
    .eq('id',parsedId.data)
    .select('id')
    .maybeSingle();
  if(res.error) return {ok:false,error:res.error.message||'Could not update ticket status.'};
  if(!res.data) return {ok:false,error:'Support request not found.'};

  await recordActivity(user.id,'support_status_updated',{id:parsedId.data,status});
  revalidatePath('/admin/support');
  revalidatePath('/participant/support');
  return {ok:true};
}

export async function updateAdminProfile(f:FormData):Promise<{ok:true;name:string;avatarUrl:string|null}|{ok:false;error:string}>{
  const {user,profile}=await authorize('admin');
  const nameCheck=validateAdminName(str(f,'name'));
  if(nameCheck.error||!nameCheck.data) return {ok:false,error:nameCheck.error||'Enter a valid display name.'};
  const nextName=nameCheck.data;

  const removeAvatar=str(f,'remove_avatar')==='1';
  const rawFile=f.get('avatar');
  const uploadedFile=rawFile instanceof File&&rawFile.size>0?rawFile:null;

  const service=adminClient();
  let avatarChange:'keep'|'remove'|'set'='keep';
  let nextAvatarUrl:string|null=(profile.avatar_url as string|null|undefined)??null;
  const previousAvatarUrl=nextAvatarUrl;

  if(uploadedFile){
    const fileCheck=validateAvatarFile({type:uploadedFile.type,size:uploadedFile.size});
    if(fileCheck.error||!fileCheck.data) return {ok:false,error:fileCheck.error||'Invalid profile picture.'};
    const {type,ext}=fileCheck.data;

    const bucketInfo=await service.storage.getBucket('avatars');
    if(bucketInfo.error){
      const created=await service.storage.createBucket('avatars',{public:true,fileSizeLimit:2*1024*1024});
      if(created.error&&!/already exists/i.test(created.error.message||'')){
        return {ok:false,error:'Could not prepare avatar storage. Apply migration 015_support_and_admin_profile.sql and try again.'};
      }
    }

    const storagePath=`${user.id}/avatar-${Date.now()}.${ext}`;
    const bytes=Buffer.from(await uploadedFile.arrayBuffer());
    const uploadRes=await service.storage.from('avatars').upload(storagePath,bytes,{
      contentType:type,
      upsert:true,
      cacheControl:'3600',
    });
    if(uploadRes.error) return {ok:false,error:'Could not upload profile picture: '+uploadRes.error.message};
    const publicRes=service.storage.from('avatars').getPublicUrl(storagePath);
    nextAvatarUrl=publicRes.data.publicUrl;
    avatarChange='set';
  }else if(removeAvatar){
    nextAvatarUrl=null;
    avatarChange='remove';
  }

  const updatePayload:Record<string,unknown>={name:nextName};
  if(avatarChange!=='keep') updatePayload.avatar_url=nextAvatarUrl;

  const updateRes=await service.from('profiles').update(updatePayload).eq('id',user.id);
  if(updateRes.error){
    const missingAvatarCol=/avatar_url/i.test(updateRes.error.message||'')||['42703','PGRST204'].includes(updateRes.error.code||'');
    if(missingAvatarCol){
      if(avatarChange!=='keep'){
        return {ok:false,error:'Profile picture column is not migrated yet. Apply supabase/migrations/015_support_and_admin_profile.sql first.'};
      }
      const retry=await service.from('profiles').update({name:nextName}).eq('id',user.id);
      if(retry.error) return {ok:false,error:'Could not update profile name: '+retry.error.message};
    }else{
      return {ok:false,error:'Could not update admin profile: '+updateRes.error.message};
    }
  }

  runInBackground(async()=>{
    await service.auth.admin.updateUserById(user.id,{user_metadata:{name:nextName}});
    if(avatarChange!=='keep'&&previousAvatarUrl){
      const marker='/storage/v1/object/public/avatars/';
      const idx=previousAvatarUrl.indexOf(marker);
      if(idx!==-1){
        const oldPath=decodeURIComponent(previousAvatarUrl.slice(idx+marker.length));
        if(oldPath.startsWith(user.id+'/')){
          await service.storage.from('avatars').remove([oldPath]);
        }
      }
    }
  });

  await recordActivity(user.id,'profile_updated',{field:avatarChange!=='keep'?'avatar':'name'});
  revalidatePath('/admin','layout');
  revalidatePath('/admin/profile');
  revalidatePath('/admin/dashboard');
  return {ok:true,name:nextName,avatarUrl:nextAvatarUrl};
}

export async function setLibraryEventStatus(
  eventId:string,
  status:EventLibraryStatus,
):Promise<{ok:true;status:EventLibraryStatus}|{ok:false;error:string}>{
  const {user}=await authorize('admin');
  const parsedId=z.string().uuid().safeParse(eventId);
  const parsedStatus=z.enum(['live','completed']).safeParse(status);
  if(!parsedId.success||!parsedStatus.success){
    return {ok:false,error:'Invalid event status request.'};
  }

  const service=adminClient();
  const res=await service.rpc('set_library_event_status',{
    target_id:parsedId.data,
    target_status:parsedStatus.data,
  });
  if(res.error){
    if(['PGRST202','42883','42P01'].includes(res.error.code||'')){
      return {ok:false,error:'Event Library migration (021_event_library.sql) has not been applied yet.'};
    }
    return {ok:false,error:res.error.message||'Could not update event status.'};
  }

  await recordActivity(user.id,parsedStatus.data==='completed'?'event_completed':'event_restored_live',{
    id:parsedId.data,
    status:parsedStatus.data,
  });

  revalidateTag('public-event-settings');
  revalidatePath('/');
  revalidatePath('/admin','layout');
  revalidatePath('/participant','layout');
  revalidatePath('/judge','layout');
  revalidatePath('/attendance','layout');
  for(const path of [
    '/admin/event-library','/admin/settings','/admin/dashboard','/admin/users',
    '/admin/registrations','/admin/teams','/admin/attendance','/admin/problem-statements',
    '/admin/rounds','/admin/judges','/admin/submissions','/admin/evaluations',
    '/admin/leaderboard','/admin/feedbacks','/admin/support','/admin/announcements',
    '/admin/logs','/admin/reports',
  ]) revalidatePath(path);

  return {ok:true,status:parsedStatus.data};
}

export async function getEventFolderContents(
  eventId:string,
):Promise<{ok:true;detail:EventLibraryFolderDetail}|{ok:false;error:string}>{
  await authorize('admin');
  const parsedId=z.string().uuid().safeParse(eventId);
  if(!parsedId.success) return {ok:false,error:'Invalid event folder ID.'};
  try{
    const detail=await loadEventLibraryFolderDetail(parsedId.data);
    if(!detail) return {ok:false,error:'Event folder not found.'};
    return {ok:true,detail};
  }catch(err){
    return {ok:false,error:err instanceof Error?err.message:'Could not load event folder details.'};
  }
}

export async function deleteCompletedLibraryEvent(
  eventId:string,
):Promise<{ok:true}|{ok:false;error:string}>{
  const {user}=await authorize('admin');
  const parsedId=z.string().uuid().safeParse(eventId);
  if(!parsedId.success) return {ok:false,error:'Invalid event folder ID.'};
  const service=adminClient();
  const res=await service
    .from('event_library')
    .delete()
    .eq('id',parsedId.data)
    .eq('status','completed')
    .select('id')
    .maybeSingle();
  if(res.error) return {ok:false,error:res.error.message||'Could not delete completed event folder.'};
  if(!res.data) return {ok:false,error:'Only completed event folders can be deleted.'};
  await recordActivity(user.id,'event_folder_deleted',{id:parsedId.data});
  revalidatePath('/admin/event-library');
  return {ok:true};
}
