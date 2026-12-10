import Link from 'next/link';
import {redirect} from 'next/navigation';
import {publicSettings} from '@/lib/public-settings';
import {getSignedInProfile,roleHome} from '@/lib/supabase';
import {registrationAvailability} from '@/lib/registration-validation.mjs';
import {Zap,ArrowRight,CalendarDays,MapPin,ClipboardCheck,Users,FileText,Trophy,ChevronRight} from 'lucide-react';
export const dynamic='force-dynamic';
const steps=[{icon:Users,title:'Register your team',description:'Join as an individual or with your teammates.'},{icon:FileText,title:'Choose your challenge',description:'Explore published problem statements.'},{icon:Trophy,title:'Build, submit & compete',description:'Track rounds and view published results.'}];
export default async function Home(){const configured=!!process.env.NEXT_PUBLIC_SUPABASE_URL;
 if(configured){
  const session=await getSignedInProfile().catch(()=>null);
  if(session){
   redirect(session.profile.role==='admin'&&session.profile.must_change_password?'/reset-password':roleHome(session.profile.role));
  }
 }
 const s=configured?await publicSettings().catch(()=>null):null;
 const facts=[{icon:CalendarDays,title:'Event date',value:s?.event_date?new Date(s.event_date).toLocaleString('en-IN',{timeZone:s.timezone}):'To be announced'},{icon:MapPin,title:'Venue',value:s?.venue||'To be announced'},{icon:ClipboardCheck,title:'Registration',value:registrationAvailability(s).open?'Open':'Closed'}];
 return <><header className="landing-nav row"><Link className="brand" href="/"><span className="logo"><Zap size={22}/></span><span className="brand-name">{s?.name||'Hackportal'}</span></Link><nav className="row" aria-label="Public navigation"><Link href="/about">About</Link><Link href="/rules">Rules</Link><Link href="/login" className="btn">Sign in <ChevronRight size={16}/></Link></nav></header>
 <main className="hero"><section className="landing-hero"><div className="landing-copy"><h1>{s?.tagline||'Build something incredible.'}</h1><p>{s?.description||'Bring your ideas to life. Collaborate, solve real-world challenges and showcase your skills.'}</p><div className="row" style={{justifyContent:'flex-start'}}><Link className="btn" href="/signup">Register for the hackathon <ArrowRight size={17}/></Link><Link className="btn secondary" href="/about">Learn more</Link></div></div><div className="landing-visual"><div className="visual-title">From idea to impact</div>{steps.map(({icon:Icon,title,description})=><div className="visual-step" key={title}><span className="metric-icon"><Icon size={21}/></span><div><strong>{title}</strong><p>{description}</p></div></div>)}</div></section>
 {!configured&&<p className="error">Event setup pending. Configure Supabase to enable registration.</p>}
 <div className="grid event-facts">{facts.map(({icon:Icon,title,value})=><section key={title} className="card"><span className="metric-icon"><Icon size={21}/></span><div><span className="muted">{title}</span><h2>{value}</h2></div></section>)}</div>
 {s&&[['Event timeline',s.timeline],['Prizes',s.prizes],['Rules and eligibility',s.rules],['Sponsors',s.sponsors],['Frequently asked questions',s.faq],['Contact',s.email]].filter(x=>x[1]).map(([title,value])=><section key={title} className="card stack"><h2>{title}</h2><p style={{whiteSpace:'pre-wrap'}}>{value}</p></section>)}</main>
 <footer className="landing-nav row"><span className="muted">{s?.name||'Hackportal'} · Single-event hackathon platform</span><Link href="/login">Sign in</Link></footer></>;}
