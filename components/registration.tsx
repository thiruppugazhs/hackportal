'use client';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {register} from '@/app/actions';
import type {RegistrationCheckout} from '@/lib/registration-payment';
import {validateRegistration,type Member} from '@/lib/registration-validation.mjs';
import {DEFAULT_TEAM_AVATAR} from '@/lib/team-avatars.mjs';
import TeamAvatarPicker from './team-avatar-picker';
const blank:Member={name:'',email:'',phone:'',college:'',department:'',year:'',roll:''};
const labels:Record<keyof Member,string>={name:'Full name',email:'Email address',phone:'Mobile number',college:'College name',department:'Department',year:'Year of study',roll:'Roll / registration number'};
const keys=Object.keys(blank) as (keyof Member)[];
type RazorpayConstructor=new(options:Record<string,unknown>)=>{
 open:()=>void;
 on:(event:'payment.failed',handler:()=>void)=>void;
};
let checkoutScript:Promise<RazorpayConstructor>|undefined;
function loadCheckout(){
 const current=()=>(window as Window&{Razorpay?:RazorpayConstructor}).Razorpay;
 const loaded=current();
 if(loaded)return Promise.resolve(loaded);
 return checkoutScript??=new Promise<RazorpayConstructor>((resolve,reject)=>{
  const script=document.createElement('script');
  script.src='https://checkout.razorpay.com/v1/checkout.js';
  const fail=()=>{script.remove();checkoutScript=undefined;reject(new Error('Checkout unavailable'));};
  script.onerror=fail;
  script.onload=()=>{const gateway=current();if(gateway)resolve(gateway);else fail();};
  document.head.append(script);
 });
}

export default function Registration({profile,min,max,individual,team,pendingPayment=false,feePaise}:{profile:{name:string;email:string;phone:string};min:number;max:number;individual:boolean;team:boolean;pendingPayment?:boolean;feePaise:number|null}){
 const router=useRouter();
 const [kind,setKind]=useState(individual?'individual':'team');
 const [members,setMembers]=useState<Member[]>(()=>[{...blank,...profile},...Array.from({length:individual?0:Math.max(min-1,0)},()=>({...blank}))]);
 const [name,setName]=useState(profile.name),[avatar,setAvatar]=useState(DEFAULT_TEAM_AVATAR),[error,setError]=useState(''),[fields,setFields]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false);
 function showErrors(message:string,errors:Record<string,string>){setError(message);setFields(errors);const first=Object.keys(errors)[0];if(first)requestAnimationFrame(()=>document.getElementById('registration-'+first)?.focus());}
 function clearField(key:string){setFields(old=>{const next={...old};delete next[key];return next;});}
 function showTeam(){router.replace('/participant/team');router.refresh();}
 async function openCheckout(checkout:RegistrationCheckout){
  const Razorpay=await loadCheckout();
  const modal=new Razorpay({
   ...checkout,
   name:'Hackportal',description:'Hackathon registration',prefill:{name:profile.name,email:profile.email,contact:profile.phone},
   config:{
    display:{
     blocks:{
      upi:{name:'UPI',instruments:[{method:'upi'}]},
      cards:{name:'Credit or debit card',instruments:[{method:'card',types:['credit','debit']}]},
     },
     hide:[{method:'upi',flows:['collect']}],
     sequence:['block.upi','block.cards'],
     preferences:{show_default_blocks:false},
    },
   },
   handler:async (payment:unknown)=>{
    setError('');
    try{
     const response=await fetch('/api/verify-payment',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payment),
     });
     const result: {success?:true;error?:string}=await response.json();
     if(response.ok&&result.success){showTeam();return;}
     setError(result.error||'Unable to verify payment. Use Resume payment to check its status.');
    }catch{
     setError('Unable to verify payment. Use Resume payment to check its status.');
    }finally{setBusy(false);router.refresh();}
   },
   modal:{ondismiss:()=>{
    setError(current=>current||'Checkout was closed. Use Resume payment to continue.');
    setBusy(false);
    router.refresh();
   }},
  });
  modal.on('payment.failed',()=>{
   setError('Payment failed. Try again in checkout or close it and use Resume payment.');
  });
  modal.open();
 }
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy)return;
  setError('');
  setFields({});
  let form:FormData|undefined;
  if(!pendingPayment){
   if(kind==='team'&&(members.length<min||members.length>max)){setError('Team size must be between '+min+' and '+max+'.');return;}
   const validation=validateRegistration({name:kind==='individual'?members[0].name:name,kind,avatar,members});
   if(!validation.ok){showErrors(validation.error,validation.fields);return;}
   form=new FormData();
   form.set('name',validation.data.name);
   form.set('kind',validation.data.kind);
   form.set('avatar',validation.data.avatar);
   form.set('members',JSON.stringify(validation.data.members));
  }
  setBusy(true);
  let checkoutOpened=false;
  try{
   if(form){
    const registration=await register(form);
    if(!registration.ok){showErrors(registration.error,registration.fields);return;}
   }
   const response=await fetch('/api/create-order',{method:'POST'});
   const result: RegistrationCheckout|{paid:true}|{error:string}=await response.json();
   if('error' in result){setError(result.error);router.refresh();return;}
   if(!response.ok)throw new Error('Checkout unavailable');
   if('paid' in result){showTeam();return;}
   await openCheckout(result);
   checkoutOpened=true;
  }catch{
   setError('Unable to open registration checkout. Check your connection and try again.');
   router.refresh();
  }finally{
   if(!checkoutOpened)setBusy(false);
  }
 }
 if(pendingPayment)return <form className="card stack" onSubmit={submit}>
  <h2>Awaiting payment</h2><p>Your team details are saved. Resume payment to finish registration.</p>
  {error&&<p className="error" role="alert">{error}</p>}
  <div><button className="btn" disabled={busy}>{busy?'Please wait…':'Resume payment'}</button></div>
 </form>;
 return <form className="records-panel registration-panel" noValidate onSubmit={submit}>
  <section className="registration-section"><h2>Participation type</h2><div className="fields"><label>Register as<select value={kind} disabled={busy} onChange={e=>{const next=e.target.value;setKind(next);setMembers(next==='individual'?[members[0]]:[members[0],...Array.from({length:Math.max(min-1,0)},()=>({...blank}))]);setFields({});setError('');}}>{individual&&<option value="individual">Individual</option>}{team&&<option value="team">Team</option>}</select></label>
  {kind==='team'&&<label>Team name<input id="registration-name" required value={name} aria-invalid={!!fields.name} onChange={e=>{setName(e.target.value);clearField('name');}}/>{fields.name&&<span className="field-error">{fields.name}</span>}</label>}</div></section>
  <section className="registration-section"><h2>Choose your team avatar</h2><TeamAvatarPicker value={avatar} onChange={next=>{setAvatar(next);clearField('avatar');}} teamName={kind==='individual'?members[0].name:name} kind={kind} disabled={busy} error={fields.avatar}/></section>
  {members.map((m,i)=><section className="registration-section" key={i}><div className="row"><h2>{i===0?'Team leader / participant':'Member '+(i+1)}</h2>{i>0&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>{setMembers(members.filter((_,j)=>i!==j));setFields({});}}>Remove</button>}</div><div className="fields">{keys.map(k=>{const key='members.'+i+'.'+k;const id='registration-'+key;return <label key={k}>{labels[k]}<input id={id} required type={k==='email'?'email':k==='phone'?'tel':'text'} inputMode={k==='phone'?'tel':undefined} autoComplete={k==='email'?'email':k==='phone'?'tel':k==='name'?'name':undefined} readOnly={i===0&&k==='email'} value={m[k]} aria-invalid={!!fields[key]} aria-describedby={fields[key]?id+'-error':undefined} onChange={e=>{setMembers(members.map((x,j)=>j===i?{...x,[k]:e.target.value}:x));clearField(key);}}/>{fields[key]&&<span className="field-error" id={id+'-error'}>{fields[key]}</span>}</label>})}</div></section>)}
  {kind==='team'&&members.length<min&&<p className="muted registration-error">Add at least {min} members to complete registration.</p>}
  {error&&<p className="error registration-error" role="alert">{error}</p>}
  {feePaise===null&&<p className="muted registration-error">Registration payments are not available yet. Contact the organizer.</p>}
  {feePaise!==null&&<p className="muted registration-error">Registration fee: {new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(feePaise/100)} per registration</p>}
  <div className="registration-footer">
   {kind==='team'&&<button type="button" disabled={busy||members.length>=max} className="btn secondary" onClick={()=>setMembers([...members,{...blank}])}>Add team member ({members.length}/{max})</button>}
   <button className="btn" disabled={busy||feePaise===null||kind==='team'&&members.length<min}>{busy?'Please wait…':'Complete payment and register'}</button>
  </div>
 </form>;
}
