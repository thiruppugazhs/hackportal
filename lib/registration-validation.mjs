import {z} from 'zod';
import {DEFAULT_TEAM_AVATAR,isValidTeamAvatar} from './team-avatars.mjs';
const required=(label)=>z.string().trim().min(1,`${label} is required.`);
export const memberSchema=z.object({name:z.string().trim().min(2,'Enter a full name.'),email:z.string().trim().email('Enter a valid email address.').transform(v=>v.toLowerCase()),phone:z.string().trim().transform(v=>v.replace(/[\s()-]/g,'')).refine(v=>/^\+?\d{7,15}$/.test(v),'Enter a valid mobile number (7–15 digits).'),college:required('College name'),department:required('Department'),year:required('Year of study'),roll:required('Roll / registration number')});
const avatarSchema=z.string().trim().optional().transform(v=>v||DEFAULT_TEAM_AVATAR).refine(v=>isValidTeamAvatar(v),'Select a valid team avatar.');
const schema=z.object({name:required('Team name'),kind:z.enum(['individual','team']),avatar:avatarSchema,members:z.array(memberSchema).min(1,'Add at least one participant.')}).superRefine((v,ctx)=>{if(v.kind==='individual'&&v.members.length!==1)ctx.addIssue({code:'custom',path:['members'],message:'Individual registration must have exactly one participant.'});const seen=new Set();v.members.forEach((m,i)=>{if(seen.has(m.email))ctx.addIssue({code:'custom',path:['members',i,'email'],message:'Each team member must have a unique email address.'});seen.add(m.email);});});
export function validateRegistration(input){const result=schema.safeParse(input);if(result.success)return {ok:true,data:result.data};const fields={};for(const issue of result.error.issues){const key=issue.path.join('.');if(!fields[key])fields[key]=issue.message;}return {ok:false,fields,error:'Please correct the highlighted registration details.'};}
const registrationTime=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});

export function registrationAvailability(settings,now=Date.now()){
  if(!settings?.registration_open)return {open:false,message:'Registration is currently closed.'};
  const start=Date.parse(settings.registration_start??'');
  const end=Date.parse(settings.registration_end??'');
  if(now<start)return {open:false,message:`Registration opens on ${registrationTime.format(start)} IST.`};
  if(now>end)return {open:false,message:`Registration ended on ${registrationTime.format(end)} IST.`};
  if(!settings.individual_allowed&&!settings.team_allowed)return {open:false,message:'Registration is unavailable because no participation types are enabled.'};
  return {open:true,message:'Registration is open.'};
}
export function registrationError(error){const message=error?.message||'';if(error?.code==='23505'){if(message.includes('teams_owner'))return 'You have already registered for this hackathon. Open My Team to view your registration.';if(message.includes('team_member_email'))return 'One of these email addresses is already registered in another team. Check the member details.';return 'A registration with these details already exists.';}const known=['Registration closed','Individual registration unavailable','Invalid team size','Invalid participation type','Invalid team avatar','Leader email must match account','Participant required'];return known.includes(message)?message+'.':'Registration could not be completed. Please try again or contact the organizer.';}
