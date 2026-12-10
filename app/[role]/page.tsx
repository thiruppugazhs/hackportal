import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {reset,password} from '@/app/actions';
import {publicSettings} from '@/lib/public-settings';
import {getSignedInProfile,roleHome} from '@/lib/supabase';
import PasswordInput from '@/components/password-input';
import {SignupForm} from '@/components/otp-forms';
import LoginForm from '@/components/login-form';
import PendingButton from '@/components/pending-button';
import {Zap,ShieldCheck,ArrowLeft,Users,FileText,Trophy} from 'lucide-react';
const authCopy:Record<string,[string,string]>={login:['Welcome back','Sign in to your hackathon workspace.'],signup:['Create your account','Create an account to join the hackathon.'],'forgot-password':['Reset your password','Enter your email address to recover your account.'],'reset-password':['Set a new password','Choose a secure password for your account.']};
function Brand(){return <Link className="brand" href="/"><span className="logo"><Zap size={22}/></span><span className="brand-name">Hackportal<small className="brand-caption">Hackathon management</small></span></Link>}
export default async function Page({params,searchParams}:{params:Promise<{role:string}>,searchParams:Promise<Record<string,string>>}){
 const {role:p}=await params;const q=await searchParams;
 if(p==='about'||p==='rules'){const configured=!!process.env.NEXT_PUBLIC_SUPABASE_URL;const settings=configured?await publicSettings().catch(()=>null):null;return <main className="hero"><Link className="btn secondary" style={{width:'fit-content'}} href="/"><ArrowLeft size={16}/> Home</Link><section className="card stack"><h1>{p==='rules'?'Rules and guidelines':'About the hackathon'}</h1><p style={{whiteSpace:'pre-wrap'}}>{(p==='rules'?settings?.rules:settings?.description)||'Event details will be announced by the organizers.'}</p></section></main>;}
 if(!authCopy[p])notFound();
 if((p==='login'||p==='signup')&&!q.error&&!q.message){
  const session=await getSignedInProfile().catch(()=>null);
  if(session){
   redirect(session.profile.role==='admin'&&session.profile.must_change_password?'/reset-password':roleHome(session.profile.role));
  }
 }
 const [title,description]=authCopy[p];
 return <main className="auth-frame"><aside className="auth-art"><Brand/><div className="auth-art-copy"><h1>Great ideas. Better together.</h1><p>One place to connect, build, submit projects and celebrate your achievements.</p><div className="stack" style={{marginTop:14}}>{[[Users,'Register and collaborate'],[FileText,'Explore challenges and submit'],[Trophy,'Compete and track your results']].map(([icon,text])=>{const Icon=icon as typeof Users;return <div className="visual-step" key={String(text)}><span className="metric-icon"><Icon size={19}/></span><strong>{String(text)}</strong></div>})}</div></div><div className="auth-art-footer"><ShieldCheck size={19}/> Secure access for organizers, judges and participants</div></aside>
 <div className="auth-main"><section className="auth"><div className="auth-mobile-brand"><Brand/></div><div className="card stack"><Link href="/" style={{width:'fit-content',display:'flex',alignItems:'center',gap:6}}><ArrowLeft size={16}/> Back to home</Link>{p!=='signup'&&<div className="stack" style={{gap:8}}><h1>{title}</h1><p>{description}</p></div>}{q.error&&<p className="error" role="alert">{q.error}</p>}{q.message&&<p role="status">{q.message}</p>}{p==='signup'?<SignupForm/>:p==='login'?<LoginForm/>:<form className="stack" action={p==='reset-password'?password:reset}>{p!=='reset-password'&&<label>Email address<input name="email" type="email" autoComplete="email" placeholder="you@example.com" required/></label>}{p!=='forgot-password'&&<PasswordInput minLength={8} autoComplete="new-password"/>}<PendingButton>Continue</PendingButton></form>}{p!=='signup'&&<div className="row"><Link href="/forgot-password">Forgot password?</Link><Link href="/signup">Create account</Link></div>}</div></section></div></main>;
}
