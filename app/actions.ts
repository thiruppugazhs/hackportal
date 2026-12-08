'use server';
import { db,authorize,adminClient } from '@/lib/supabase';
import { redirect } from 'next/navigation';
import { revalidatePath,revalidateTag } from 'next/cache';
import { z } from 'zod';
import { calculate } from '@/lib/ranking.mjs';
import {otpDigest,sendOtp} from '@/lib/email-otp';
import {deliverRegistrationConfirmation} from '@/lib/registration-confirmation';
import {validateRegistration,registrationError} from '@/lib/registration-validation.mjs';
import {validateMarks,evaluationError} from '@/lib/evaluation-validation.mjs';
const str=(f:FormData,k:string)=>String(f.get(k)||'').trim();
const num=(f:FormData,k:string)=>Number(str(f,k));
const check=(f:FormData,k:string)=>f.get(k)==='on';
const date=(f:FormData,k:string)=>str(f,k)?new Date(str(f,k)+'+05:30').toISOString():null;
function fail(error:{message:string}|null){if(error)throw new Error(error.message);}
export async function login(f:FormData){const c=await db();const {data,error}=await c.auth.signInWithPassword({email:str(f,'email'),password:String(f.get('password')||'')});if(error)redirect('/login?error='+encodeURIComponent(error.message==='fetch failed'?'Unable to connect to Supabase. Check your internet connection and project settings.':error.message));const result=await c.from('profiles').select('role,active,must_change_password,email_verified').eq('id',data.user.id).single();if(result.error||!result.data?.active||(result.data.role==='participant'&&!result.data.email_verified)){await c.auth.signOut();redirect('/login?error='+encodeURIComponent(result.error?'Your account profile is unavailable. Ask the organizer to check the database setup.':'Your account is inactive or email verification is incomplete.'));}redirect(result.data.must_change_password?'/reset-password':'/'+result.data.role+'/dashboard');}
export async function requestSignupOtp(f:FormData){const email=z.string().email().safeParse(str(f,'email').toLowerCase());if(!email.success)return {error:'Enter a valid email address'};return sendOtp(email.data,'signup',email.data);}
export async function signup(f:FormData){const parsed=z.object({name:z.string().min(2),email:z.string().email(),phone:z.string().min(7),password:z.string().min(8),otp:z.string().regex(/^\d{6}$/)}).safeParse(Object.fromEntries(f));if(!parsed.success)return {error:'Complete all fields and enter the six-digit verification code.'};const v=parsed.data;v.email=v.email.toLowerCase().trim();if(v.password!==String(f.get('confirm')||''))return {error:'Passwords do not match'};const service=adminClient();const verification=await service.rpc('consume_email_challenge',{e:v.email,p:'signup',t:v.email,d:otpDigest(v.email,'signup',v.email,v.otp)});if(verification.error||!verification.data)return {error:'Invalid or expired verification code. Request a new code if needed.'};const {data,error}=await service.auth.admin.createUser({email:v.email,password:v.password,email_confirm:true,user_metadata:{name:v.name,phone:v.phone}});if(error||!data.user)return {error:'Could not create account. If you already have an account, sign in instead.'};const result=await service.from('profiles').update({email_verified:true}).eq('id',data.user.id).eq('role','participant').select('id').single();if(result.error)return {error:'Account created but verification could not be recorded. Contact the organizer.'};return {ok:true};}
export async function logout(){const c=await db();await c.auth.signOut();redirect('/');}
export async function reset(f:FormData){const c=await db();const {error}=await c.auth.resetPasswordForEmail(str(f,'email'),{redirectTo:process.env.NEXT_PUBLIC_SITE_URL+'/auth/callback?next=/reset-password'});if(error)throw new Error(error.message);redirect('/forgot-password?message=Check+your+email');}
export async function password(f:FormData){const {client,user}=await authorize();const p=z.string().min(8).parse(str(f,'password'));fail((await client.auth.updateUser({password:p})).error);if(process.env.SUPABASE_SERVICE_ROLE_KEY)fail((await adminClient().from('profiles').update({must_change_password:false}).eq('id',user.id)).error);redirect('/');}
export async function register(f:FormData){const {client}=await authorize('participant');let members:unknown;try{members=JSON.parse(str(f,'members'));}catch{return {ok:false as const,error:'Invalid registration details. Please try again.',fields:{}};}const parsed=validateRegistration({name:str(f,'name'),kind:str(f,'kind'),members});if(!parsed.ok)return parsed;const {data,error}=await client.rpc('register_team',{team_name:parsed.data.name,participation:parsed.data.kind,members:parsed.data.members});if(error||!data)return {ok:false as const,error:registrationError(error),fields:{}};revalidatePath('/participant/register');revalidatePath('/participant/team');revalidatePath('/participant/dashboard');return {ok:true as const};}
export async function requestSelectionOtp(f:FormData){const {client,user,profile}=await authorize('participant');const p=z.string().uuid().safeParse(str(f,'id'));if(!p.success)return {error:'Invalid problem statement'};const [s,t,problem,selected]=await Promise.all([client.from('event_settings').select('selection_open,allow_change').single(),client.from('teams').select('id').eq('owner',user.id).eq('status','approved').maybeSingle(),client.from('problem_statements').select('id,capacity').eq('id',p.data).eq('published',true).maybeSingle(),client.from('problem_selections').select('problem_id').maybeSingle()]);if(!s.data?.selection_open||!t.data||!problem.data)return {error:'Problem selection is unavailable'};if(selected.data&&(selected.data.problem_id===p.data||!s.data.allow_change))return {error:'A problem has already been selected'};const counts=await client.rpc('problem_counts');if(counts.error||Number(counts.data?.find((x:{problem_id:string;selected:number})=>x.problem_id===p.data)?.selected||0)>=problem.data.capacity)return {error:'Problem is full or unavailable'};return sendOtp(profile.email.toLowerCase(),'selection',user.id+':'+p.data);}
export async function choose(f:FormData){const {user,profile}=await authorize('participant');const p=z.string().uuid().safeParse(str(f,'id'));const code=str(f,'otp');if(!p.success||!/^\d{6}$/.test(code))return {error:'Enter a valid six-digit code'};const email=profile.email.toLowerCase();const {data,error}=await adminClient().rpc('select_problem_verified',{u:user.id,p:p.data,d:otpDigest(email,'selection',user.id+':'+p.data,code)});if(error||data!=='ok')return {error:error?'Could not verify selection. Contact the organizer.':String(data)};revalidatePath('/participant/dashboard');revalidatePath('/participant/problem-statements');return {ok:true};}
export async function evaluate(f:FormData){const {client,profile,user}=await authorize('judge');if(profile.must_change_password)redirect('/reset-password');const ids=z.object({round:z.string().uuid(),team:z.string().uuid(),mode:z.enum(['draft','submit'])}).safeParse({round:str(f,'round_id'),team:str(f,'team_id'),mode:str(f,'mode')});if(!ids.success)return {ok:false as const,error:'Select a valid assigned round and team.'};const {round,team,mode}=ids.data;const [roundResult,existing]=await Promise.all([client.from('rounds').select('max_marks,evaluation_open,completed').eq('id',round).maybeSingle(),client.from('evaluations').select('submitted').eq('round_id',round).eq('team_id',team).eq('judge_id',user.id).maybeSingle()]);if(roundResult.error||!roundResult.data?.evaluation_open||roundResult.data.completed)return {ok:false as const,error:'Evaluation is closed or unavailable for this round.'};if(existing.error)return {ok:false as const,error:'Unable to load the existing evaluation.'};if(existing.data?.submitted&&mode==='draft')return {ok:false as const,error:'This evaluation is already submitted. Use Update evaluation to change marks.'};const marks=validateMarks(str(f,'marks'),Number(roundResult.data.max_marks));if(!marks.ok)return marks;const result=await client.rpc('save_evaluation',{r:round,t:team,m:marks.marks,feedback:str(f,'remarks'),final:mode==='submit'});if(result.error)return {ok:false as const,error:evaluationError(result.error)};for(const path of ['/judge/submissions','/judge/evaluations','/judge/history','/judge/dashboard','/admin/evaluations','/admin/leaderboard','/admin/dashboard'])revalidatePath(path);return {ok:true as const,message:mode==='submit'?'Evaluation submitted. Marks have been saved to the admin leaderboard.':'Draft saved. Submit the evaluation to include marks in the leaderboard.'};}
export async function saveAdmin(f:FormData){const {client,user}=await authorize('admin');const action=str(f,'action');const id=str(f,'id');const section=({problem:'problem-statements',problem_publication:'problem-statements',problem_publish_all:'problem-statements',problem_selection_gate:'problem-statements',round:'rounds',registration:'teams',assignment:'rounds',eligibility:'rounds',remove_assignment:'rounds',remove_eligibility:'rounds',judge:'judges',judge_status:'judges',override:'leaderboard',publish:'leaderboard',unpublish:'leaderboard',announcement:'announcements',settings:'settings'} as Record<string,string>)[action]||'dashboard';let result:{error:{message:string}|null}={error:null};let sendRegistrationConfirmation=false;let createdJudgeId:string|undefined;try{switch(action){
case 'problem':{const value={title:str(f,'title'),category:str(f,'category'),description:str(f,'description'),outcomes:str(f,'outcomes'),reference_url:str(f,'reference_url'),capacity:z.number().int().positive().parse(num(f,'capacity'))};result=await (id?client.from('problem_statements').update(value).eq('id',id):client.from('problem_statements').insert(value));break;}
case 'problem_publish_all':result=await client.from('problem_statements').update({published:true}).eq('published',false);break;
case 'problem_publication':result=await client.from('problem_statements').update({published:str(f,'published')==='true'}).eq('id',z.string().uuid().parse(id));break;
case 'problem_selection_gate':result=await client.from('event_settings').update({selection_open:str(f,'enabled')==='true'}).eq('id',true);break;
case 'round':{const value={name:str(f,'name'),position:num(f,'position'),instructions:str(f,'instructions'),starts_at:date(f,'starts_at'),deadline:date(f,'deadline'),max_marks:num(f,'max_marks'),formats:str(f,'formats').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean),max_mb:num(f,'max_mb'),max_files:num(f,'max_files')};result=await(id?client.from('rounds').update(value).eq('id',id):client.from('rounds').insert(value));break;}
case 'registration': {
  const status=z.enum(['pending','approved','rejected','cancelled']).parse(str(f,'status'));
  const teamId=z.string().uuid().parse(id);
  const update=await client.from('teams').update({status,name:str(f,'name')}).eq('id',teamId).select('id').single();
  result=update;
  sendRegistrationConfirmation=status==='approved'&&Boolean(update.data);
  break;
}
case 'assignment':result=await client.from('judge_assignments').upsert({round_id:str(f,'round_id'),judge_id:str(f,'judge_id')});break;
case 'eligibility':{const team=str(f,'team_id');const {data}=await client.from('teams').select('id').eq('status','approved');const ids=team==='all'?(data||[]).map(t=>t.id):[team];if(ids.length)result=await client.from('round_teams').upsert(ids.map(team_id=>({round_id:str(f,'round_id'),team_id})));break;}
case 'remove_assignment':result=await client.from('judge_assignments').delete().eq('round_id',str(f,'round_id')).eq('judge_id',str(f,'judge_id'));break;
case 'remove_eligibility':result=await client.from('round_teams').delete().eq('round_id',str(f,'round_id')).eq('team_id',str(f,'team_id'));break;
case 'judge':{const email=z.string().email().parse(str(f,'email'));const service=adminClient();const {data,error}=await service.auth.admin.createUser({email,password:z.string().min(8).parse(str(f,'password')),email_confirm:true,user_metadata:{name:str(f,'name'),phone:str(f,'phone')}});if(error?.code==='email_exists'||error?.code==='user_already_exists')throw new Error('This email already belongs to an account. Use a different email or manage the existing judge.');fail(error);if(!data.user)throw new Error('Judge not created');createdJudgeId=data.user.id;result=await service.from('profiles').update({role:'judge',designation:str(f,'designation'),organization:str(f,'organization'),must_change_password:true}).eq('id',data.user.id);break;}
case 'judge_status':result=await client.from('profiles').update({active:check(f,'active')}).eq('id',id).eq('role','judge');break;
case 'override':{const reason=str(f,'reason');if(reason.length<3)throw new Error('Enter a reason for the score adjustment (at least 3 characters).');const round=z.string().uuid('Select a round.').parse(str(f,'round_id'));const team=z.string().uuid('Select a team.').parse(str(f,'team_id'));const {data:r,error:roundError}=await client.from('rounds').select('max_marks').eq('id',round).single();if(roundError||!r)throw new Error('Select a valid round.');const rawMarks=str(f,'marks');const marks=Number(rawMarks);if(!rawMarks||!Number.isFinite(marks)||marks<0||marks>Number(r.max_marks))throw new Error('Enter a valid score between 0 and '+r.max_marks+'.');result=await client.from('score_overrides').upsert({round_id:round,team_id:team,marks,reason,modified_by:user.id,updated_at:new Date().toISOString()});break;}
case 'publish':{const scope=str(f,'scope');const rows=await leaderboard(client,scope);result=await client.from('leaderboard_publications').upsert({scope,entries:rows,published:true,published_at:new Date().toISOString()},{onConflict:'scope'});break;}
case 'unpublish':result=await client.from('leaderboard_publications').update({published:false}).eq('scope',str(f,'scope'));break;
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
case 'settings':{const value:Record<string,string|number|boolean|null>={};for(const key of ['name','tagline','description','venue','email','timezone','rules','prizes','sponsors','timeline','faq'])value[key]=str(f,key);for(const key of ['registration_start','registration_end','event_date'])value[key]=date(f,key);value.min_team=num(f,'min_team');value.max_team=num(f,'max_team');result=await client.from('event_settings').update(value).eq('id',true);break;}
case 'delete':{const table=z.enum(['problem_statements','rounds','announcements']).parse(str(f,'table'));result=await client.from(table).delete().eq('id',id);break;}
default:throw new Error('Unknown action');}fail(result.error);fail((await client.from('audit_logs').insert({actor:user.id,action,details:{id}})).error);}catch(e){const message=e instanceof z.ZodError?(e.issues[0]?.message||'Please check the entered details.'):e instanceof Error?e.message:'Unable to save changes. Please try again.';redirect('/admin/'+section+'?error='+encodeURIComponent(message.slice(0,240)));}revalidatePath('/admin/'+section);if(section==='problem-statements'){revalidatePath('/participant/dashboard');revalidatePath('/participant/problem-statements');}if(action==='registration')revalidatePath('/admin/teams');if(action==='settings'){revalidateTag('public-event-settings');revalidatePath('/');}revalidatePath('/admin/dashboard');
if(sendRegistrationConfirmation){
  try{await deliverRegistrationConfirmation(id);}
  catch{
    redirect('/admin/teams?error='+encodeURIComponent('Registration approved. Email delivery could not be confirmed. Save the approved registration again to retry.'));
  }
}
if(createdJudgeId)redirect('/admin/judges?added='+createdJudgeId);if(action==='override')redirect('/admin/leaderboard');}

const roundSwitch=z.enum(['published','submissions_open','evaluation_open','completed']);
const settingsSwitch=z.enum(['registration_open','individual_allowed','team_allowed','approval_required','allow_edit','selection_open','allow_change']);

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
      result=await client.from('event_settings').update({[key]:value}).eq('id',true).select('id').single();
      break;
    }
    case 'judge': {
      section='judges';
      z.literal('active').parse(field);
      result=await client.from('profiles').update({active:value}).eq('id',z.string().uuid().parse(id)).eq('role','judge').select('id').single();
      break;
    }
    default:return {error:'Unsupported switch.'};
  }

  if(result.error) return {error:result.error.message.slice(0,200)};
  const audit=await client.from('audit_logs').insert({actor:user.id,action:group+'_switch',details:{id,field,enabled:value}});
  if(audit.error) console.error('Failed to audit admin switch',audit.error.code);
  revalidatePath('/admin/'+section);
  revalidatePath('/admin/dashboard');
  if(group==='settings'){
    revalidateTag('public-event-settings');
    revalidatePath('/');
  }
  return {error:null};
}
export async function leaderboard(client:Awaited<ReturnType<typeof db>>,scope='overall'){const tables=['teams','rounds','round_teams','judge_assignments','evaluations','score_overrides'];const data=await Promise.all(tables.map(async t=>{const r=await client.from(t).select('*');fail(r.error);return r.data||[];}));return calculate(data[0],data[1],data[2],data[3],data[4],data[5],scope);}
