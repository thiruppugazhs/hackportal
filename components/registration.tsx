'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {register} from '@/app/actions';
import {validateRegistration,type Member} from '@/lib/registration-validation.mjs';
import {DEFAULT_TEAM_AVATAR} from '@/lib/team-avatars.mjs';
import TeamAvatarPicker from './team-avatar-picker';
const blank:Member={name:'',email:'',phone:'',college:'',department:'',year:'',roll:''};
const labels:Record<keyof Member,string>={name:'Full name',email:'Email address',phone:'Mobile number',college:'College name',department:'Department',year:'Year of study',roll:'Roll / registration number'};
const keys=Object.keys(blank) as (keyof Member)[];
export default function Registration({profile,min,max,individual,team}:{profile:{name:string;email:string;phone:string};min:number;max:number;individual:boolean;team:boolean}){
 const router=useRouter();
 const [kind,setKind]=useState(individual?'individual':'team');
 const [members,setMembers]=useState<Member[]>(()=>[{...blank,...profile},...Array.from({length:individual?0:Math.max(min-1,0)},()=>({...blank}))]);
 const [name,setName]=useState(profile.name),[avatar,setAvatar]=useState(DEFAULT_TEAM_AVATAR),[error,setError]=useState(''),[fields,setFields]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false);
 function showErrors(message:string,errors:Record<string,string>){setError(message);setFields(errors);const first=Object.keys(errors)[0];if(first)requestAnimationFrame(()=>document.getElementById('registration-'+first)?.focus());}
 function clearField(key:string){setFields(old=>{const next={...old};delete next[key];return next;});}
 async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();if(busy)return;setError('');setFields({});if(kind==='team'&&(members.length<min||members.length>max)){setError('Team size must be between '+min+' and '+max+'.');return;}const validation=validateRegistration({name:kind==='individual'?members[0].name:name,kind,avatar,members});if(!validation.ok){showErrors(validation.error,validation.fields);return;}setBusy(true);try{const f=new FormData();f.set('name',validation.data.name);f.set('kind',validation.data.kind);f.set('avatar',validation.data.avatar);f.set('members',JSON.stringify(validation.data.members));const result=await register(f);if(!result.ok){showErrors(result.error,result.fields);return;}router.replace('/participant/team');}catch{setError('Unable to complete registration. Check your connection and try again.');}finally{setBusy(false);}}
 return <form className="records-panel registration-panel" noValidate onSubmit={submit}>
  <section className="registration-section"><h2>Participation type</h2><div className="fields"><label>Register as<select value={kind} disabled={busy} onChange={e=>{const next=e.target.value;setKind(next);setMembers(next==='individual'?[members[0]]:[members[0],...Array.from({length:Math.max(min-1,0)},()=>({...blank}))]);setFields({});setError('');}}>{individual&&<option value="individual">Individual</option>}{team&&<option value="team">Team</option>}</select></label>
  {kind==='team'&&<label>Team name<input id="registration-name" required value={name} aria-invalid={!!fields.name} onChange={e=>{setName(e.target.value);clearField('name');}}/>{fields.name&&<span className="field-error">{fields.name}</span>}</label>}</div></section>
  <section className="registration-section"><h2>Choose your team avatar</h2><TeamAvatarPicker value={avatar} onChange={next=>{setAvatar(next);clearField('avatar');}} teamName={kind==='individual'?members[0].name:name} kind={kind} disabled={busy} error={fields.avatar}/></section>
  {members.map((m,i)=><section className="registration-section" key={i}><div className="row"><h2>{i===0?'Team leader / participant':'Member '+(i+1)}</h2>{i>0&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>{setMembers(members.filter((_,j)=>i!==j));setFields({});}}>Remove</button>}</div><div className="fields">{keys.map(k=>{const key='members.'+i+'.'+k;const id='registration-'+key;return <label key={k}>{labels[k]}<input id={id} required type={k==='email'?'email':k==='phone'?'tel':'text'} inputMode={k==='phone'?'tel':undefined} autoComplete={k==='email'?'email':k==='phone'?'tel':k==='name'?'name':undefined} readOnly={i===0&&k==='email'} value={m[k]} aria-invalid={!!fields[key]} aria-describedby={fields[key]?id+'-error':undefined} onChange={e=>{setMembers(members.map((x,j)=>j===i?{...x,[k]:e.target.value}:x));clearField(key);}}/>{fields[key]&&<span className="field-error" id={id+'-error'}>{fields[key]}</span>}</label>})}</div></section>)}
  {kind==='team'&&members.length<min&&<p className="muted registration-error">Add at least {min} members to complete registration.</p>}
  {error&&<p className="error registration-error" role="alert">{error}</p>}
  <div className="registration-footer">
   {kind==='team'&&<button type="button" disabled={busy||members.length>=max} className="btn secondary" onClick={()=>setMembers([...members,{...blank}])}>Add team member ({members.length}/{max})</button>}
   <button className="btn" disabled={busy||kind==='team'&&members.length<min}>{busy?'Submitting…':'Complete registration'}</button>
  </div>
 </form>;
}
